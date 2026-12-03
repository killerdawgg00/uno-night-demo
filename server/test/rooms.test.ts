import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import type { ClientToServerEvents, PlayerView, RoomUpdate, ServerToClientEvents } from '@uno/shared';
import { createApp } from '../src/app';
import { seededRng } from '../src/engine';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let url = '';
let close: () => Promise<void>;
const clients: Client[] = [];

beforeAll(async () => {
  const { httpServer, manager, io } = createApp({ manager: { rng: seededRng(3), botDelayMs: [60, 80] } });
  await new Promise<void>((r) => httpServer.listen(0, r));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
  close = async () => {
    clients.forEach((c) => c.disconnect());
    manager.close();
    await new Promise<void>((r) => io.close(() => r()));
  };
});
afterAll(() => close());

function connect(): Promise<Client> {
  const c: Client = ioClient(url, { transports: ['websocket'], forceNew: true });
  clients.push(c);
  return new Promise((resolve) => c.on('connect', () => resolve(c)));
}

function next<E extends keyof ServerToClientEvents>(c: Client, event: E, pred: (p: Parameters<ServerToClientEvents[E]>[0]) => boolean = () => true) {
  return new Promise<Parameters<ServerToClientEvents[E]>[0]>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), 15000);
    const handler = (p: Parameters<ServerToClientEvents[E]>[0]) => {
      if (!pred(p)) return;
      clearTimeout(timer);
      (c as unknown as { off(e: string, h: unknown): void }).off(event, handler);
      resolve(p);
    };
    (c as unknown as { on(e: string, h: unknown): void }).on(event, handler);
  });
}

describe('rooms over Socket.IO', () => {
  it('creates, joins, starts and only sends each player their own hand', async () => {
    const host = await connect();
    const guest = await connect();

    const joined = next(host, 'room:joined');
    host.emit('room:create', { name: 'Ama' });
    const { roomCode } = await joined;
    expect(roomCode).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);

    const guestJoined = next(guest, 'room:joined');
    const twoPlayers = next(host, 'room:update', (u: RoomUpdate) => u.players.length === 2);
    guest.emit('room:join', { code: roomCode.toLowerCase(), name: 'Kofi' });
    const guestSession = await guestJoined;
    await twoPlayers;

    const hostView = next(host, 'game:state');
    const guestView = next(guest, 'game:state');
    host.emit('game:start');
    const [hv, gv] = (await Promise.all([hostView, guestView])) as [PlayerView, PlayerView];

    expect(hv.opponents).toHaveLength(1);
    expect(hv.opponents[0].cardCount).toBe(gv.you.hand.length);
    const hostIds = new Set(hv.you.hand.map((c) => c.id));
    const guestPayload = JSON.stringify(gv);
    for (const id of hostIds) expect(guestPayload).not.toContain(id);
    expect(guestPayload).not.toContain('drawPile"');

    // Late joiners are refused.
    const late = await connect();
    const lateErr = next(late, 'game:error');
    late.emit('room:join', { code: roomCode, name: 'Late' });
    expect((await lateErr).code).toBe('GAME_IN_PROGRESS');

    // Rejoin with the session token restores the seat and the view.
    guest.disconnect();
    const again = await connect();
    const restored = next(again, 'game:state');
    again.emit('room:rejoin', { code: roomCode, playerId: guestSession.playerId, token: guestSession.token });
    expect((await restored).you.id).toBe(guestSession.playerId);

    // Bad tokens are rejected.
    const thief = await connect();
    const thiefErr = next(thief, 'game:error');
    thief.emit('room:rejoin', { code: roomCode, playerId: guestSession.playerId, token: 'nope' });
    expect((await thiefErr).code).toBe('SESSION_INVALID');
  });

  it('names tables, previews them by code, and gives late joiners the chat so far', async () => {
    const host = await connect();
    const created = next(host, 'room:update');
    host.emit('room:create', { name: 'Ama' });
    const first = await created;
    expect(first.label).toBe("Ama's table");

    const renamed = next(host, 'room:update', (u: RoomUpdate) => u.label === 'Friday Uno');
    host.emit('room:label', { label: '  Friday   Uno ' });
    await renamed;

    const res = await fetch(`${url}/api/rooms/${first.code.toLowerCase()}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ code: first.code, label: 'Friday Uno', players: 1, maxPlayers: 5, inGame: false });
    expect((await fetch(`${url}/api/rooms/ZZZZ`)).status).toBe(404);

    const echoed = next(host, 'chat:message');
    host.emit('chat:send', { text: 'hi all' });
    await echoed;

    const guest = await connect();
    const history = next(guest, 'chat:history');
    guest.emit('room:join', { code: first.code, name: 'Kofi' });
    expect((await history).map((m) => m.text)).toEqual(['hi all']);

    // Only the host can rename.
    const err = next(guest, 'game:error');
    guest.emit('room:label', { label: 'Mine now' });
    expect((await err).code).toBe('NOT_HOST');
  });

  it('can name the table when creating it', async () => {
    const c = await connect();
    const u = next(c, 'room:update');
    c.emit('room:create', { name: 'Esi', label: 'Sunday cards' });
    expect((await u).label).toBe('Sunday cards');
  });

  it('rejects invalid payloads', async () => {
    const c = await connect();
    const err = next(c, 'game:error');
    c.emit('room:create', { name: '' });
    expect((await err).code).toBe('BAD_PAYLOAD');
    const err2 = next(c, 'game:error');
    (c as unknown as { emit(e: string, p: unknown): void }).emit('game:play', { cardId: 42 });
    expect((await err2).code).toBe('BAD_PAYLOAD');
  });

  it('bots play a full round against a human who keeps timing out via draw', async () => {
    const host = await connect();
    const joined = next(host, 'room:joined');
    host.emit('room:create', { name: 'Solo' });
    const session = await joined;
    host.emit('room:addBot');
    await next(host, 'room:update', (u: RoomUpdate) => u.players.length === 2);
    host.emit('room:settings', { targetScore: 0 });
    host.on('game:state', (v: PlayerView) => {
      if (v.phase !== 'playing' && v.phase !== 'choosingColor') return;
      if (v.choosingColor) host.emit('game:chooseColor', { color: 'red' });
      else if (v.challenge) host.emit('game:challenge', { accept: true });
      else if (v.actorId === v.you.id) {
        const card = v.you.hand.find((c) => v.playableCardIds.includes(c.id));
        if (card) {
          if (v.you.hand.length === 2) host.emit('game:uno');
          host.emit('game:play', { cardId: card.id, chosenColor: card.color === 'wild' ? 'blue' : undefined });
        } else if (v.canPass) host.emit('game:pass');
        else host.emit('game:draw');
      }
    });
    const chatted = next(host, 'chat:message');
    const cleared = next(host, 'chat:cleared');
    const roundOver = next(host, 'game:roundOver');
    const over = next(host, 'game:over');
    host.emit('game:start');
    host.emit('chat:send', { text: 'good luck' });
    await chatted;
    const round = await roundOver;
    await cleared;
    const loser = Object.keys(round.points)[0];
    expect(round.hands[loser].length).toBeGreaterThan(0);
    const result = await over;
    expect(Object.keys(result.scores)).toHaveLength(2);

    // Reconnecting after the round: the old messages are gone.
    const again = await connect();
    const history = next(again, 'chat:history');
    again.emit('room:rejoin', { code: session.roomCode, playerId: session.playerId, token: session.token });
    expect(await history).toEqual([]);
  }, 30_000);
});
