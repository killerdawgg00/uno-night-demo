import { customAlphabet, nanoid } from 'nanoid';
import {
  CHAT_HISTORY,
  DEFAULT_SETTINGS,
  DISCONNECT_GRACE_MS,
  EMPTY_ROOM_TTL_MS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  NO_TIMER_GRACE_SEC,
  RATE_LIMIT_PER_SEC,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type ClientEventName,
} from '@uno/shared';
import { applyAction, chooseBotActions, getActorId, startRound, type Action, type Rng } from '../engine';
import { MemoryRoomStore, type RoomStore } from './store';
import type { IoServer, IoSocket, Room, SeatPlayer } from './types';
import { schemas, type Payload } from './validation';
import { buildView, publicRoom } from './view';

type Timeout = ReturnType<typeof setTimeout>;

interface RoomTimers {
  turn?: Timeout;
  turnKey?: string;
  bot?: Timeout;
  botKey?: string;
  uno?: Timeout;
  unoFor?: number;
  botCatch?: Timeout;
  disconnect: Map<string, Timeout>;
}

export interface ManagerOptions {
  store?: RoomStore;
  rng?: Rng;
  now?: () => number;
  /** [min, max] bot "thinking" delay in ms. */
  botDelayMs?: [number, number];
  disconnectGraceMs?: number;
}

const BOT_NAMES = ['Robo Rita', 'Bolt', 'Pixel', 'Nova', 'Sprocket', 'Echo', 'Dot', 'Widget', 'Cosmo', 'Ziggy'];
const isBotSeat = (p: SeatPlayer) => p.isBot || p.botControlled;

export class RoomManager {
  readonly store: RoomStore;
  private timers = new Map<string, RoomTimers>();
  private rng: Rng;
  private now: () => number;
  private botDelay: [number, number];
  private graceMs: number;
  private sweepHandle?: ReturnType<typeof setInterval>;
  private makeCode = customAlphabet(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH);

  constructor(private io: IoServer, opts: ManagerOptions = {}) {
    this.store = opts.store ?? new MemoryRoomStore();
    this.rng = opts.rng ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.botDelay = opts.botDelayMs ?? [800, 1500];
    this.graceMs = opts.disconnectGraceMs ?? DISCONNECT_GRACE_MS;
  }

  attach() {
    this.io.on('connection', (socket) => this.onConnection(socket));
    this.sweepHandle = setInterval(() => this.sweep(), 60_000);
    this.sweepHandle.unref?.();
    return this;
  }

  close() {
    if (this.sweepHandle) clearInterval(this.sweepHandle);
    for (const code of [...this.timers.keys()]) this.clearTimers(code);
  }

  // ───────────────────────── socket wiring ─────────────────────────

  private onConnection(socket: IoSocket) {
    let windowStart = 0;
    let count = 0;
    const allow = () => {
      const t = Date.now();
      if (t - windowStart >= 1000) {
        windowStart = t;
        count = 0;
      }
      return ++count <= RATE_LIMIT_PER_SEC;
    };

    const on = <E extends ClientEventName>(event: E, handler: (payload: Payload<E>) => void) => {
      (socket as unknown as { on(ev: string, fn: (raw: unknown) => void): void }).on(event, (raw) => {
        if (!allow()) return; // over the rate limit: drop silently
        const parsed = schemas[event].safeParse(raw);
        if (!parsed.success) {
          socket.emit('game:error', { code: 'BAD_PAYLOAD', message: parsed.error.issues[0]?.message ?? 'Invalid request.' });
          return;
        }
        try {
          handler(parsed.data as Payload<E>);
        } catch (err) {
          console.error(`[${event}]`, err);
          socket.emit('game:error', { code: 'SERVER_ERROR', message: 'Something went wrong.' });
        }
      });
    };

    on('room:create', ({ name, label }) => this.createRoom(socket, name, label));
    on('room:label', ({ label }) => this.setLabel(socket, label));
    on('room:join', ({ code, name }) => this.joinRoom(socket, code, name));
    on('room:rejoin', (p) => this.rejoin(socket, p.code, p.playerId, p.token));
    on('room:leave', () => this.detach(socket));
    on('room:kick', ({ playerId }) => this.kick(socket, playerId));
    on('room:settings', (patch) => this.updateSettings(socket, patch));
    on('room:addBot', () => this.addBot(socket));
    on('room:removeBot', ({ playerId }) => this.removeBot(socket, playerId));
    on('game:start', () => this.startGame(socket));
    on('game:nextRound', () => this.nextRound(socket));
    on('game:playAgain', () => this.playAgain(socket));
    on('game:play', (p) => this.gameAction(socket, (id) => ({ type: 'play', playerId: id, ...p })));
    on('game:chooseColor', ({ color }) => this.gameAction(socket, (id) => ({ type: 'chooseColor', playerId: id, color })));
    on('game:draw', () => this.gameAction(socket, (id) => ({ type: 'draw', playerId: id })));
    on('game:pass', () => this.gameAction(socket, (id) => ({ type: 'pass', playerId: id })));
    on('game:uno', () => this.gameAction(socket, (id) => ({ type: 'uno', playerId: id })));
    on('game:catch', ({ targetId }) => this.gameAction(socket, (id) => ({ type: 'catch', playerId: id, targetId })));
    on('game:challenge', ({ accept }) => this.gameAction(socket, (id) => ({ type: 'challenge', playerId: id, accept })));
    on('game:jumpIn', ({ cardId }) => this.gameAction(socket, (id) => ({ type: 'jumpIn', playerId: id, cardId })));
    on('chat:send', ({ text }) => {
      const c = this.ctx(socket);
      if (!c) return;
      const msg = { from: c.player.id, name: c.player.name, text, at: this.now() };
      c.room.chat.push(msg);
      if (c.room.chat.length > CHAT_HISTORY) c.room.chat.shift();
      this.io.to(c.room.code).emit('chat:message', msg);
    });
    on('react:send', ({ emoji }) => {
      const c = this.ctx(socket);
      if (c) this.io.to(c.room.code).emit('react:show', { from: c.player.id, emoji });
    });
    socket.on('disconnect', () => this.onDisconnect(socket));
  }

  private err(socket: IoSocket | undefined, code: string, message: string) {
    socket?.emit('game:error', { code, message });
  }

  private ctx(socket: IoSocket): { room: Room; player: SeatPlayer } | null {
    const { roomCode, playerId } = socket.data;
    const room = roomCode ? this.store.get(roomCode) : undefined;
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player || player.socketId !== socket.id) {
      this.err(socket, 'NOT_IN_ROOM', 'You are not in a room.');
      return null;
    }
    room.lastActivity = this.now();
    return { room, player };
  }

  private hostCtx(socket: IoSocket) {
    const c = this.ctx(socket);
    if (c && c.room.hostId !== c.player.id) {
      this.err(socket, 'NOT_HOST', 'Only the host can do that.');
      return null;
    }
    return c;
  }

  // ───────────────────────── lobby ─────────────────────────

  private createRoom(socket: IoSocket, name: string, label?: string) {
    this.detach(socket);
    let code: string;
    do code = this.makeCode();
    while (this.store.has(code));
    const player = this.newHuman(name, socket.id);
    const now = this.now();
    const room: Room = {
      code,
      label: label ?? `${name}'s table`,
      chat: [],
      hostId: player.id,
      players: [player],
      settings: { ...DEFAULT_SETTINGS },
      game: null,
      roundNumber: 0,
      createdAt: now,
      lastActivity: now,
    };
    this.store.set(room);
    this.bind(socket, room, player);
    this.broadcast(room);
  }

  private joinRoom(socket: IoSocket, code: string, name: string) {
    const room = this.store.get(code);
    if (!room) return this.err(socket, 'ROOM_NOT_FOUND', `There is no room with code ${code}.`);
    if (socket.data.roomCode === code) return this.err(socket, 'ALREADY_IN_ROOM', 'You are already in this room.');
    if (room.game) return this.err(socket, 'GAME_IN_PROGRESS', 'That game has already started. Ask the host to start a new one.');
    if (room.players.length >= MAX_PLAYERS) return this.err(socket, 'ROOM_FULL', `That room is full (${MAX_PLAYERS} players max).`);
    this.detach(socket);
    const player = this.newHuman(this.uniqueName(room, name), socket.id);
    room.players.push(player);
    room.lastActivity = this.now();
    this.bind(socket, room, player);
    this.broadcast(room);
  }

  private rejoin(socket: IoSocket, code: string, playerId: string, token: string) {
    const room = this.store.get(code);
    const p = room?.players.find((x) => x.id === playerId);
    if (!room || !p || p.isBot || p.token !== token) {
      return this.err(socket, 'SESSION_INVALID', 'That game is no longer available.');
    }
    if (socket.data.roomCode && (socket.data.roomCode !== code || socket.data.playerId !== playerId)) this.detach(socket);
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) {
        old.leave(code);
        old.data = {};
        old.emit('room:kicked', { reason: 'You opened this game somewhere else.' });
      }
    }
    const t = this.timersFor(code);
    clearTimeout(t.disconnect.get(p.id));
    t.disconnect.delete(p.id);
    const wasBotControlled = p.botControlled;
    p.socketId = socket.id;
    p.connected = true;
    p.botControlled = false;
    p.disconnectedAt = undefined;
    if (room.settings.turnTimerSec === 0 || wasBotControlled) t.turnKey = undefined;
    room.lastActivity = this.now();
    this.bind(socket, room, p);
    this.afterChange(room);
  }

  /** Leave whatever room this socket is in (explicit leave). */
  private detach(socket: IoSocket) {
    const { roomCode, playerId } = socket.data;
    socket.data = {};
    if (!roomCode) return;
    void socket.leave(roomCode);
    const room = this.store.get(roomCode);
    const p = room?.players.find((x) => x.id === playerId);
    if (room && p && p.socketId === socket.id) this.removePlayer(room, p);
  }

  private kick(socket: IoSocket, targetId: string) {
    const c = this.hostCtx(socket);
    if (!c) return;
    const target = c.room.players.find((p) => p.id === targetId);
    if (!target || target.id === c.player.id) return this.err(socket, 'BAD_TARGET', "You can't remove that player.");
    if (target.socketId) {
      const s = this.io.sockets.sockets.get(target.socketId);
      if (s) {
        s.emit('room:kicked', { reason: 'The host removed you from the game.' });
        void s.leave(c.room.code);
        s.data = {};
      }
    }
    this.removePlayer(c.room, target);
  }

  /**
   * Removes a player. During a game the seat is kept and handed to a bot so the round
   * can continue; in the lobby (or between games) the seat is freed.
   */
  private removePlayer(room: Room, p: SeatPlayer) {
    const t = this.timersFor(room.code);
    clearTimeout(t.disconnect.get(p.id));
    t.disconnect.delete(p.id);
    if (room.hostId === p.id) this.passHost(room, p.id);
    const midRound = room.game && (room.game.state.phase === 'playing' || room.game.state.phase === 'choosingColor');
    if (midRound) {
      p.isBot = true;
      p.botControlled = false;
      p.connected = true;
      p.socketId = null;
      p.token = nanoid();
      t.turnKey = undefined;
    } else {
      room.players = room.players.filter((x) => x !== p);
    }
    if (!room.players.some((x) => !x.isBot)) return this.deleteRoom(room.code);
    if (room.game && room.game.state.phase !== 'playing' && room.game.state.phase !== 'choosingColor' && room.players.length < MIN_PLAYERS) {
      room.game = null; // not enough players left for another round: back to the lobby
    }
    this.afterChange(room);
  }

  private passHost(room: Room, leavingId: string) {
    const idx = room.players.findIndex((p) => p.id === leavingId);
    const n = room.players.length;
    const candidates = Array.from({ length: n - 1 }, (_, k) => room.players[(idx + 1 + k) % n]);
    const next = candidates.find((p) => !p.isBot && p.connected) ?? candidates.find((p) => !p.isBot);
    if (next) room.hostId = next.id;
  }

  private setLabel(socket: IoSocket, label: string) {
    const c = this.hostCtx(socket);
    if (!c) return;
    c.room.label = label;
    this.broadcast(c.room);
  }

  private updateSettings(socket: IoSocket, patch: Payload<'room:settings'>) {
    const c = this.hostCtx(socket);
    if (!c) return;
    if (c.room.game) return this.err(socket, 'NOT_IN_LOBBY', 'Settings can only be changed in the lobby.');
    c.room.settings = { ...c.room.settings, ...patch };
    this.broadcast(c.room);
  }

  private addBot(socket: IoSocket) {
    const c = this.hostCtx(socket);
    if (!c) return;
    const { room } = c;
    if (room.game) return this.err(socket, 'NOT_IN_LOBBY', 'Bots can only be added in the lobby.');
    if (room.players.length >= MAX_PLAYERS) return this.err(socket, 'ROOM_FULL', `The room is full (${MAX_PLAYERS} players max).`);
    const used = new Set(room.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? this.uniqueName(room, 'Bot');
    room.players.push({ id: nanoid(10), name, socketId: null, connected: true, score: 0, isBot: true, botControlled: false, token: nanoid() });
    this.broadcast(room);
  }

  private removeBot(socket: IoSocket, playerId: string) {
    const c = this.hostCtx(socket);
    if (!c) return;
    if (c.room.game) return this.err(socket, 'NOT_IN_LOBBY', 'Bots can only be removed in the lobby.');
    const bot = c.room.players.find((p) => p.id === playerId && p.isBot);
    if (!bot) return this.err(socket, 'BAD_TARGET', 'That bot is not here.');
    c.room.players = c.room.players.filter((p) => p !== bot);
    this.broadcast(c.room);
  }

  // ───────────────────────── game flow ─────────────────────────

  private startGame(socket: IoSocket) {
    const c = this.hostCtx(socket);
    if (!c) return;
    const { room } = c;
    if (room.game) return this.err(socket, 'ALREADY_STARTED', 'The game has already started.');
    if (room.players.length < MIN_PLAYERS) return this.err(socket, 'NOT_ENOUGH_PLAYERS', `You need at least ${MIN_PLAYERS} players (add a bot?).`);
    for (const p of room.players) p.score = 0;
    room.roundNumber = 0;
    this.beginRound(room);
  }

  private nextRound(socket: IoSocket) {
    const c = this.hostCtx(socket);
    if (!c) return;
    if (c.room.game?.state.phase !== 'roundOver') return this.err(socket, 'BAD_PHASE', 'The round is not over yet.');
    this.beginRound(c.room);
  }

  private playAgain(socket: IoSocket) {
    const c = this.hostCtx(socket);
    if (!c) return;
    if (c.room.game?.state.phase !== 'gameOver') return this.err(socket, 'BAD_PHASE', 'The game is not over yet.');
    for (const p of c.room.players) p.score = 0;
    c.room.roundNumber = 0;
    this.beginRound(c.room);
  }

  private beginRound(room: Room) {
    if (room.players.length < MIN_PLAYERS) {
      room.game = null;
      return this.afterChange(room);
    }
    room.roundNumber++;
    room.lastRound = undefined;
    const { game, events } = startRound(
      room.players.map((p) => p.id),
      room.settings,
      this.rng,
      { startIndex: room.roundNumber - 1, roundNumber: room.roundNumber },
    );
    room.game = game;
    const t = this.timersFor(room.code);
    t.turnKey = undefined;
    t.botKey = undefined;
    for (const ev of events) this.io.to(room.code).emit('game:event', ev);
    this.afterChange(room);
  }

  private gameAction(socket: IoSocket, build: (playerId: string) => Action) {
    const c = this.ctx(socket);
    if (!c) return;
    if (!c.room.game) return this.err(socket, 'NO_GAME', 'The game has not started.');
    this.apply(c.room, build(c.player.id), socket);
  }

  /** Runs an action through the engine and, if legal, commits it and notifies everyone. */
  private apply(room: Room, action: Action, socket?: IoSocket): boolean {
    if (!room.game) return false;
    const res = applyAction(room.game, action, this.rng, this.now());
    if (!res.ok) {
      this.err(socket, res.code, res.message);
      return false;
    }
    room.game = res.game;
    room.lastActivity = this.now();
    for (const ev of res.events) this.io.to(room.code).emit('game:event', ev);
    if (res.roundEnd) {
      const winner = room.players.find((p) => p.id === res.roundEnd!.winnerId);
      if (winner) winner.score += res.roundEnd.gained;
      const scores = Object.fromEntries(room.players.map((p) => [p.id, p.score]));
      room.lastRound = { ...res.roundEnd, scores };
      // Chat only lives for the round it was sent in.
      room.chat = [];
      this.io.to(room.code).emit('chat:cleared');
      this.io.to(room.code).emit('game:roundOver', room.lastRound);
      const target = room.settings.targetScore;
      if (target === 0 || (winner && winner.score >= target)) {
        room.game.state.phase = 'gameOver';
        const champion = [...room.players].sort((a, b) => b.score - a.score)[0];
        this.io.to(room.code).emit('game:over', { winnerId: champion.id, scores });
      }
    }
    this.afterChange(room);
    return true;
  }

  // ───────────────────────── timers & bots ─────────────────────────

  private timersFor(code: string): RoomTimers {
    let t = this.timers.get(code);
    if (!t) {
      t = { disconnect: new Map() };
      this.timers.set(code, t);
    }
    return t;
  }

  private clearTimers(code: string) {
    const t = this.timers.get(code);
    if (!t) return;
    clearTimeout(t.turn);
    clearTimeout(t.bot);
    clearTimeout(t.uno);
    clearTimeout(t.botCatch);
    for (const h of t.disconnect.values()) clearTimeout(h);
    this.timers.delete(code);
  }

  private scheduleTimers(room: Room) {
    const t = this.timersFor(room.code);
    const g = room.game;
    const active = g && (g.state.phase === 'playing' || g.state.phase === 'choosingColor');
    if (!g || !active) {
      clearTimeout(t.turn);
      clearTimeout(t.bot);
      clearTimeout(t.uno);
      clearTimeout(t.botCatch);
      t.turnKey = t.botKey = undefined;
      t.unoFor = undefined;
      if (g) g.state.turnDeadline = undefined;
      return;
    }
    const s = g.state;
    const now = this.now();
    const actorId = getActorId(g)!;
    const actor = room.players.find((p) => p.id === actorId);

    // Turn timer (or the 30 s grace timer for a disconnected human when no timer is set).
    const turnKey = `${actorId}|${s.turnSeq}|${s.phase}`;
    if (turnKey !== t.turnKey) {
      t.turnKey = turnKey;
      clearTimeout(t.turn);
      s.turnDeadline = undefined;
      if (actor && !isBotSeat(actor)) {
        const sec = room.settings.turnTimerSec || (!actor.connected ? NO_TIMER_GRACE_SEC : 0);
        if (sec > 0) {
          s.turnDeadline = now + sec * 1000;
          t.turn = setTimeout(() => this.onTurnTimeout(room.code, turnKey), sec * 1000);
        }
      }
    }

    // Bot moves.
    const botKey = `${turnKey}|${s.drawnCardId ?? ''}|${s.wild4Pending ? 'w4' : ''}`;
    if (actor && isBotSeat(actor)) {
      if (botKey !== t.botKey) {
        t.botKey = botKey;
        clearTimeout(t.bot);
        const [min, max] = this.botDelay;
        t.bot = setTimeout(() => this.runBot(room.code, botKey), min + this.rng() * (max - min));
      }
    } else {
      clearTimeout(t.bot);
      t.botKey = undefined;
    }

    // UNO catch window.
    if (s.unoWindow) {
      if (t.unoFor !== s.unoWindow.expiresAt) {
        t.unoFor = s.unoWindow.expiresAt;
        clearTimeout(t.uno);
        clearTimeout(t.botCatch);
        t.uno = setTimeout(() => this.expireUno(room.code), Math.max(0, s.unoWindow.expiresAt - now) + 20);
        const targetId = s.unoWindow.playerId;
        const catchers = room.players.filter((p) => isBotSeat(p) && p.id !== targetId);
        if (catchers.length > 0 && this.rng() < 0.5) {
          const catcher = catchers[Math.floor(this.rng() * catchers.length)];
          t.botCatch = setTimeout(() => {
            const r = this.store.get(room.code);
            if (r?.game) this.apply(r, { type: 'catch', playerId: catcher.id, targetId });
          }, 1100 + this.rng() * 1500);
        }
      }
    } else {
      clearTimeout(t.uno);
      clearTimeout(t.botCatch);
      t.unoFor = undefined;
    }
  }

  private runBot(code: string, botKey: string) {
    const room = this.store.get(code);
    const t = this.timers.get(code);
    if (!room?.game || !t || t.botKey !== botKey) return;
    t.botKey = undefined;
    const actorId = getActorId(room.game);
    if (!actorId) return;
    const actions = chooseBotActions(room.game, actorId, this.rng);
    let ok = actions.length > 0;
    for (const a of actions) {
      if (!this.apply(room, a)) {
        ok = false;
        break;
      }
    }
    if (!ok && getActorId(room.game) === actorId) this.apply(room, { type: 'timeout', playerId: actorId });
  }

  private onTurnTimeout(code: string, turnKey: string) {
    const room = this.store.get(code);
    const t = this.timers.get(code);
    if (!room?.game || !t || t.turnKey !== turnKey) return;
    const actorId = getActorId(room.game);
    if (actorId) this.apply(room, { type: 'timeout', playerId: actorId });
  }

  private expireUno(code: string) {
    const room = this.store.get(code);
    if (room?.game) this.apply(room, { type: 'expireUno' });
  }

  // ───────────────────────── connection lifecycle ─────────────────────────

  private onDisconnect(socket: IoSocket) {
    const { roomCode, playerId } = socket.data;
    if (!roomCode) return;
    const room = this.store.get(roomCode);
    const p = room?.players.find((x) => x.id === playerId);
    if (!room || !p || p.socketId !== socket.id) return;
    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = this.now();
    const t = this.timersFor(room.code);
    clearTimeout(t.disconnect.get(p.id));
    t.disconnect.set(p.id, setTimeout(() => this.onGraceExpired(room.code, p.id), this.graceMs));
    if (room.settings.turnTimerSec === 0) t.turnKey = undefined; // starts the grace timer if it's their turn
    this.afterChange(room);
  }

  private onGraceExpired(code: string, playerId: string) {
    const room = this.store.get(code);
    const p = room?.players.find((x) => x.id === playerId);
    if (!room || !p || p.connected) return;
    this.timersFor(code).disconnect.delete(playerId);
    if (room.game) {
      // Keep the seat; a bot plays it until the player comes back.
      p.botControlled = true;
      if (room.hostId === p.id) this.passHost(room, p.id);
      this.timersFor(code).turnKey = undefined;
      this.afterChange(room);
    } else {
      this.removePlayer(room, p);
    }
  }

  private sweep() {
    const now = this.now();
    for (const room of this.store.all()) {
      const humansOnline = room.players.some((p) => !p.isBot && p.connected);
      if (humansOnline) {
        room.emptySince = undefined;
      } else {
        room.emptySince ??= now;
        if (now - room.emptySince >= EMPTY_ROOM_TTL_MS) this.deleteRoom(room.code);
      }
    }
  }

  private deleteRoom(code: string) {
    this.clearTimers(code);
    this.store.delete(code);
  }

  // ───────────────────────── helpers ─────────────────────────

  private newHuman(name: string, socketId: string): SeatPlayer {
    return { id: nanoid(10), name, socketId, connected: true, score: 0, isBot: false, botControlled: false, token: nanoid(32) };
  }

  private uniqueName(room: Room, name: string) {
    const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let k = 2; ; k++) {
      const candidate = `${name.slice(0, NAME_MAX - String(k).length - 1)} ${k}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private bind(socket: IoSocket, room: Room, player: SeatPlayer) {
    socket.data = { roomCode: room.code, playerId: player.id };
    void socket.join(room.code);
    socket.emit('room:joined', { roomCode: room.code, playerId: player.id, token: player.token });
    socket.emit('chat:history', room.chat);
  }

  private afterChange(room: Room) {
    if (!this.store.has(room.code)) return;
    this.scheduleTimers(room);
    this.broadcast(room);
  }

  private broadcast(room: Room) {
    this.io.to(room.code).emit('room:update', publicRoom(room));
    if (!room.game) return;
    const now = this.now();
    for (const p of room.players) {
      if (!p.socketId || !p.connected) continue;
      const view = buildView(room, p.id, now);
      if (view) this.io.to(p.socketId).emit('game:state', view);
    }
  }
}
