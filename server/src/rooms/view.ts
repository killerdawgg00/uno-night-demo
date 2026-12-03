import type { OpponentView, PlayerView, PublicPlayer, RoomUpdate } from '@uno/shared';
import { getActorId, jumpInCardIds, playableCardIds } from '../engine';
import type { Room } from './types';

export function publicRoom(room: Room): RoomUpdate {
  const players: PublicPlayer[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    connected: p.connected,
    isBot: p.isBot,
    botControlled: p.botControlled,
    score: p.score,
  }));
  return {
    code: room.code,
    label: room.label,
    players,
    hostId: room.hostId,
    settings: room.settings,
    phase: room.game?.state.phase ?? 'lobby',
  };
}

/**
 * The only game data a client ever receives. Contains the viewer's own hand,
 * and just card counts for everyone else. The draw pile is reduced to a count.
 */
export function buildView(room: Room, playerId: string, now: number): PlayerView | null {
  const g = room.game;
  if (!g) return null;
  const s = g.state;
  const n = g.players.length;
  const myIdx = g.players.findIndex((p) => p.id === playerId);
  const meSeat = room.players.find((p) => p.id === playerId);
  if (myIdx < 0 || !meSeat) return null;
  const me = g.players[myIdx];

  const opponents: OpponentView[] = [];
  for (let k = 1; k < n; k++) {
    const ep = g.players[(myIdx + k) % n];
    const seat = room.players.find((p) => p.id === ep.id);
    opponents.push({
      id: ep.id,
      name: seat?.name ?? '?',
      cardCount: ep.hand.length,
      connected: seat?.connected ?? false,
      score: seat?.score ?? 0,
      calledUno: ep.calledUno,
      isBot: seat?.isBot ?? false,
      botControlled: seat?.botControlled ?? false,
    });
  }

  const myTurn = s.phase === 'playing' && s.turnIndex === myIdx;
  return {
    roomCode: room.code,
    roundNumber: s.roundNumber,
    hostId: room.hostId,
    you: { id: me.id, name: meSeat.name, hand: me.hand, score: meSeat.score, calledUno: me.calledUno },
    opponents,
    topCard: s.discardPile[s.discardPile.length - 1] ?? null,
    discardTop: s.discardPile.slice(-5),
    currentColor: s.currentColor,
    turnPlayerId: g.players[s.turnIndex].id,
    actorId: getActorId(g),
    direction: s.direction,
    drawPileCount: s.drawPile.length,
    pendingDraw: s.pendingDraw,
    phase: s.phase,
    playableCardIds: playableCardIds(g, me.id),
    jumpInCardIds: jumpInCardIds(g, me.id),
    canDraw: myTurn && !s.drawnCardId,
    canPass: myTurn && !!s.drawnCardId,
    drawnCardId: myTurn ? s.drawnCardId : null,
    choosingColor: s.phase === 'choosingColor' && s.choosing?.playerId === me.id,
    challenge: s.wild4Pending?.targetId === me.id ? { fromId: s.wild4Pending.byId, amount: s.pendingDraw } : undefined,
    unoWindow: s.unoWindow,
    turnDeadline: s.turnDeadline,
    serverNow: now,
    settings: room.settings,
    winnerId: s.winnerId,
    lastRound: room.lastRound,
  };
}
