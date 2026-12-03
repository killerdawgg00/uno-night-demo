import { describeCard, type Card, type Color, type GameEvent, type PlayerView } from '@uno/shared';
import { socket } from './lib/socket';
import { saveSession, saveName } from './lib/session';
import { playSound } from './lib/audio';
import { addFlights, badge, floatReaction, nameOf, showSplash, toast, useStore } from './store';

const set = useStore.setState;
const get = useStore.getState;

let initialised = false;

export function initNet() {
  if (initialised) return;
  initialised = true;

  socket.on('connect', () => {
    set({ connected: true });
    const session = get().session;
    if (session) {
      set({ rejoining: true });
      socket.emit('room:rejoin', { code: session.roomCode, playerId: session.playerId, token: session.sessionToken });
    }
  });
  socket.on('disconnect', () => set({ connected: false }));

  socket.on('room:joined', ({ roomCode, playerId, token }) => {
    const session = { roomCode, playerId, sessionToken: token };
    saveSession(session);
    set({ session, rejoining: false });
    if (location.pathname !== '/') history.replaceState(null, '', '/');
  });

  socket.on('room:update', (room) => {
    const prev = get().room;
    set({ room });
    if (room.phase === 'lobby') set({ view: null, roundResult: null, gameOver: null });
    if (prev && prev.hostId !== room.hostId && room.hostId === get().session?.playerId) toast('You are now the host', 'good');
  });

  socket.on('game:state', (view) => {
    const prev = get().view;
    const patch: Partial<ReturnType<typeof get>> = { view, clockOffset: view.serverNow - Date.now() };
    if (prev && prev.turnPlayerId !== view.turnPlayerId) patch.turnTicks = get().turnTicks + 1;
    if (view.phase === 'playing' || view.phase === 'choosingColor') {
      patch.roundResult = null;
      patch.gameOver = null;
    }
    if (!prev || prev.roundNumber !== view.roundNumber) patch.playedBy = {};
    // Drop stale pickers if the card is no longer playable.
    const { pendingWild, pendingSeven } = get();
    if (pendingWild && !view.playableCardIds.includes(pendingWild)) patch.pendingWild = null;
    if (pendingSeven && !view.playableCardIds.includes(pendingSeven) && !view.jumpInCardIds.includes(pendingSeven)) patch.pendingSeven = null;
    set(patch);
    const myTurnNow = view.actorId === view.you.id;
    const myTurnBefore = !!prev && prev.phase === 'playing' && prev.actorId === prev.you.id;
    if (myTurnNow && !myTurnBefore && view.phase === 'playing') {
      playSound('turn');
      showSplash('turn', 'Your turn');
    }
  });

  socket.on('game:event', (ev) => queueEvent(ev));

  socket.on('game:error', ({ code, message }) => {
    if (code === 'SESSION_INVALID') {
      saveSession(null);
      set({ session: null, rejoining: false, room: null, view: null });
      return;
    }
    playSound('error');
    toast(message, 'error');
  });

  socket.on('game:roundOver', (result) => {
    set({ roundResult: result });
    playSound('win');
  });
  socket.on('game:over', (payload) => set({ gameOver: payload, confettiAt: Date.now() }));

  socket.on('chat:message', (msg) => {
    // In the lobby the chat is always on screen, so nothing is "unread".
    set((s) => ({ chat: [...s.chat.slice(-49), msg], unreadChat: s.chatOpen || !s.view ? 0 : s.unreadChat + 1 }));
  });
  socket.on('chat:history', (msgs) => set({ chat: msgs, unreadChat: 0 }));
  socket.on('chat:cleared', () => set({ chat: [], unreadChat: 0 }));
  socket.on('react:show', ({ from, emoji }) => floatReaction(from, emoji));

  socket.on('room:kicked', ({ reason }) => {
    saveSession(null);
    set({ session: null, room: null, view: null, rejoining: false });
    toast(reason, 'error', 4000);
  });

  if (socket.connected) set({ connected: true });
}

// ───────────────────────── events → toasts / badges / sounds ─────────────────────────

let queue: GameEvent[] = [];
let flushScheduled = false;

function queueEvent(ev: GameEvent) {
  queue.push(ev);
  applyEventSideEffects(ev);
  if (!flushScheduled) {
    flushScheduled = true;
    setTimeout(flushEvents, 0);
  }
}

function applyEventSideEffects(ev: GameEvent) {
  const me = get().session?.playerId;
  switch (ev.type) {
    case 'deal': {
      set({ dealAt: Date.now() });
      const v = get().view;
      showSplash('start', "Let's Play!", v && v.phase === 'roundOver' ? `Round ${v.roundNumber + 1}` : undefined);
      playSound('shuffle');
      const ids = get().room?.players.map((p) => p.id) ?? [];
      const n = ids.length;
      const myIdx = ids.indexOf(me ?? '');
      ids.forEach((id, i) => {
        if (id === me) return;
        const order = (i - myIdx + n) % n;
        addFlights(id, 7, 350 + order * 60, 60 * n);
      });
      break;
    }
    case 'play':
    case 'jumpIn':
      if (ev.card && ev.actorId) set((s) => ({ playedBy: { ...s.playedBy, [ev.card!.id]: ev.actorId! } }));
      playSound('play');
      break;
    case 'draw':
      playSound('draw');
      if (ev.actorId && ev.actorId !== me) addFlights(ev.actorId, ev.amount ?? 1);
      break;
    case 'skip':
      if (ev.targetId) badge(ev.targetId, '⊘', 'skip');
      break;
    case 'draw2':
      if (ev.targetId) badge(ev.targetId, `+${ev.amount ?? 2}`, 'draw');
      break;
    case 'wild4':
      if (ev.targetId) badge(ev.targetId, `+${ev.amount ?? 4}`, 'draw');
      break;
    case 'caught':
      if (ev.targetId) badge(ev.targetId, '+2', 'draw');
      break;
    case 'uno':
      if (ev.actorId) {
        badge(ev.actorId, 'UNO!', 'uno');
        showSplash('uno', 'UNO!', ev.actorId === me ? 'You called it!' : `${nameOf(ev.actorId)} called it!`);
      }
      playSound('uno');
      break;
    case 'swap':
    case 'rotate':
      set({ lastSwapAt: Date.now() });
      break;
    case 'reshuffle':
      playSound('shuffle');
      break;
  }
}

const COLOR_NAME: Record<Color, string> = { red: 'red', yellow: 'yellow', green: 'green', blue: 'blue' };

function cardName(card?: Card) {
  return card ? describeCard(card) : 'a card';
}

function flushEvents() {
  flushScheduled = false;
  const events = queue;
  queue = [];
  const me = get().session?.playerId;
  const who = (id?: string | null) => nameOf(id);
  const draws = (id: string | undefined, n: number) => (id === me ? `you draw ${n}` : `${who(id)} draws ${n}`);

  let line: string | null = null;
  const extra: string[] = [];
  const flush = () => {
    if (line) toast(extra.length ? `${line} → ${extra.join(', ')}` : line);
    line = null;
    extra.length = 0;
  };

  for (const ev of events) {
    switch (ev.type) {
      case 'play':
        flush();
        line = `${who(ev.actorId)} played ${cardName(ev.card)}`;
        break;
      case 'jumpIn':
        flush();
        line = `⚡ ${who(ev.actorId)} jumped in with ${cardName(ev.card)}`;
        break;
      case 'colorChosen':
        if (line) line += ` (${COLOR_NAME[ev.color!]})`;
        else toast(`${who(ev.actorId)} chose ${COLOR_NAME[ev.color!]}`);
        break;
      case 'skip':
        extra.push(ev.targetId === me ? 'you are skipped' : `${who(ev.targetId)} is skipped`);
        break;
      case 'reverse':
        extra.push('direction reversed');
        break;
      case 'draw2':
      case 'wild4':
        extra.push(draws(ev.targetId, ev.amount ?? 2));
        break;
      case 'swap':
        extra.push(`swaps hands with ${ev.targetId === me ? 'you' : who(ev.targetId)}`);
        break;
      case 'rotate':
        extra.push('all hands rotate');
        break;
      case 'draw':
        if (ev.reason === 'turn' && ev.actorId !== me) {
          flush();
          toast(`${who(ev.actorId)} drew ${ev.amount === 1 ? 'a card' : `${ev.amount} cards`}`);
        } else if (ev.reason === 'stack') {
          flush();
          toast(`${who(ev.actorId)} ${ev.actorId === me ? 'take' : 'takes'} ${ev.amount} cards`);
        }
        break;
      case 'pass':
        if (ev.actorId !== me) toast(`${who(ev.actorId)} passed`);
        break;
      case 'uno':
        flush(); // announced by the full-screen splash instead of a toast
        break;
      case 'caught':
        flush();
        toast(`🚨 ${who(ev.actorId)} caught ${ev.targetId === me ? 'you' : who(ev.targetId)} — +2`, 'error');
        break;
      case 'challengeWon':
        flush();
        toast(`Challenge succeeded! ${who(ev.targetId)} draws 4`, 'good');
        break;
      case 'challengeLost':
        flush();
        toast(`Challenge failed — ${draws(ev.actorId ?? undefined, ev.amount ?? 6)}`, 'error');
        break;
      case 'timeout':
        flush();
        toast(`⏰ ${who(ev.actorId)} ran out of time`);
        break;
      case 'reshuffle':
        toast('Discard pile reshuffled');
        break;
      case 'deal':
        if (ev.card) toast(`New round! Starting card: ${cardName(ev.card)}`, 'good');
        break;
      case 'roundOver':
        flush();
        break;
    }
  }
  flush();
}

// ───────────────────────── intents ─────────────────────────

export const actions = {
  create(name: string, label?: string) {
    saveName(name);
    set({ name });
    socket.emit('room:create', label ? { name, label } : { name });
  },
  setLabel: (label: string) => socket.emit('room:label', { label }),
  join(code: string, name: string) {
    saveName(name);
    set({ name });
    socket.emit('room:join', { code, name });
  },
  leave() {
    socket.emit('room:leave');
    saveSession(null);
    set({ session: null, room: null, view: null, roundResult: null, gameOver: null, chat: [] });
  },
  /** Tap on one of my cards (3D or 2D). */
  tapCard(card: Card) {
    const v = get().view;
    if (!v) return;
    const myTurn = v.playableCardIds.includes(card.id);
    if (myTurn) {
      if (card.color === 'wild') return set({ pendingWild: card.id });
      if (card.value === '7' && v.settings.sevenZero && v.opponents.length > 1 && v.you.hand.length > 1) return set({ pendingSeven: card.id });
      return socket.emit('game:play', { cardId: card.id });
    }
    if (v.jumpInCardIds.includes(card.id)) return socket.emit('game:jumpIn', { cardId: card.id });
  },
  chooseColor(color: Color) {
    const { pendingWild, view } = get();
    if (pendingWild) {
      socket.emit('game:play', { cardId: pendingWild, chosenColor: color });
      set({ pendingWild: null });
    } else if (view?.choosingColor) {
      socket.emit('game:chooseColor', { color });
    }
  },
  chooseSwapTarget(targetId: string) {
    const { pendingSeven } = get();
    if (pendingSeven) socket.emit('game:play', { cardId: pendingSeven, swapTargetId: targetId });
    set({ pendingSeven: null });
  },
  draw() {
    if (get().view?.canDraw) socket.emit('game:draw');
  },
  pass: () => socket.emit('game:pass'),
  uno: () => socket.emit('game:uno'),
  catchPlayer: (targetId: string) => socket.emit('game:catch', { targetId }),
  challenge: (accept: boolean) => socket.emit('game:challenge', { accept }),
  react: (emoji: string) => socket.emit('react:send', { emoji }),
  chat: (text: string) => socket.emit('chat:send', { text }),
};

export function isMyTurn(v: PlayerView | null) {
  return !!v && v.actorId === v.you.id;
}
