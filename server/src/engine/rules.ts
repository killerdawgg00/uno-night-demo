import { COLORS, HAND_SIZE, MAX_PLAYERS, MIN_PLAYERS, UNO_WINDOW_MS, cardPoints, describeCard } from '@uno/shared';
import type { Card, Color, DrawReason, GameEvent, GameEventType, GameState, Settings } from '@uno/shared';
import { createDeck, shuffle, type Rng } from './deck';

/*
 * Pure, deterministic Uno rules. No I/O, no clocks, no Math.random:
 * randomness comes from the injected `rng`, time from the `now` argument.
 * `applyAction` never mutates its input; it returns a new game object.
 */

export interface EnginePlayer {
  id: string;
  hand: Card[];
  calledUno: boolean;
}

export interface EngineGame {
  players: EnginePlayer[];
  settings: Settings;
  state: GameState;
}

export interface RoundEnd {
  winnerId: string;
  points: Record<string, number>;
  hands: Record<string, Card[]>;
  gained: number;
}

export type Action =
  | { type: 'play'; playerId: string; cardId: string; chosenColor?: Color; swapTargetId?: string }
  | { type: 'chooseColor'; playerId: string; color: Color }
  | { type: 'draw'; playerId: string }
  | { type: 'pass'; playerId: string }
  | { type: 'uno'; playerId: string }
  | { type: 'catch'; playerId: string; targetId: string }
  | { type: 'challenge'; playerId: string; accept: boolean }
  | { type: 'jumpIn'; playerId: string; cardId: string }
  | { type: 'timeout'; playerId: string }
  | { type: 'expireUno' };

export type ActionResult =
  | { ok: true; game: EngineGame; events: GameEvent[]; roundEnd?: RoundEnd }
  | { ok: false; code: string; message: string };

export class RuleError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function fail(code: string, message: string): never {
  throw new RuleError(code, message);
}

interface Ctx {
  g: EngineGame;
  rng: Rng;
  now: number;
  events: GameEvent[];
  roundEnd?: RoundEnd;
}

// ───────────────────────── helpers ─────────────────────────

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function stepIndex(g: EngineGame, from: number, k: number): number {
  return mod(from + g.state.direction * k, g.players.length);
}

export function topCard(s: GameState): Card | undefined {
  return s.discardPile[s.discardPile.length - 1];
}

export function canPlayCard(card: Card, s: GameState): boolean {
  if (card.color === 'wild') return true;
  const top = topCard(s);
  return card.color === s.currentColor || (!!top && card.value === top.value);
}

export function handPoints(hand: Card[]): number {
  return hand.reduce((sum, c) => sum + cardPoints(c), 0);
}

/** The colour a player holds most of (ties broken by COLORS order). */
export function bestColor(hand: Card[]): Color {
  let best: Color = COLORS[0];
  let max = -1;
  for (const color of COLORS) {
    const n = hand.filter((c) => c.color === color).length;
    if (n > max) {
      max = n;
      best = color;
    }
  }
  return best;
}

export function playerIndex(g: EngineGame, id: string): number {
  return g.players.findIndex((p) => p.id === id);
}

/** Who must act right now, or null if nobody (round over). */
export function getActorId(g: EngineGame): string | null {
  const s = g.state;
  if (s.phase === 'choosingColor') return s.choosing?.playerId ?? null;
  if (s.phase === 'playing') return g.players[s.turnIndex]?.id ?? null;
  return null;
}

export function playableCardIds(g: EngineGame, playerId: string): string[] {
  const s = g.state;
  const idx = playerIndex(g, playerId);
  if (idx < 0 || s.phase !== 'playing' || s.turnIndex !== idx) return [];
  const hand = g.players[idx].hand;
  if (s.wild4Pending) return g.settings.stacking ? hand.filter((c) => c.value === 'wild4').map((c) => c.id) : [];
  if (s.pendingDraw > 0) return hand.filter((c) => c.value === s.pendingDrawType).map((c) => c.id);
  if (s.drawnCardId) return hand.filter((c) => c.id === s.drawnCardId && canPlayCard(c, s)).map((c) => c.id);
  return hand.filter((c) => canPlayCard(c, s)).map((c) => c.id);
}

export function jumpInCardIds(g: EngineGame, playerId: string): string[] {
  const s = g.state;
  const idx = playerIndex(g, playerId);
  if (!g.settings.jumpIn || idx < 0 || s.phase !== 'playing' || s.wild4Pending || s.turnIndex === idx) return [];
  const top = topCard(s);
  if (!top || top.color === 'wild') return [];
  return g.players[idx].hand.filter((c) => c.color === top.color && c.value === top.value).map((c) => c.id);
}

function emit(ctx: Ctx, ev: GameEvent) {
  ctx.events.push(ev);
}

function advance(ctx: Ctx, k: number) {
  const s = ctx.g.state;
  s.turnIndex = stepIndex(ctx.g, s.turnIndex, k);
  s.turnSeq++;
  s.drawnCardId = null;
}

function reshuffle(ctx: Ctx) {
  const s = ctx.g.state;
  if (s.discardPile.length <= 1) return;
  const top = s.discardPile.pop()!;
  // Cards carry no chosen colour, so wilds go back "blank" automatically.
  s.drawPile = shuffle(s.discardPile, ctx.rng);
  s.discardPile = [top];
  emit(ctx, { type: 'reshuffle', actorId: null, amount: s.drawPile.length });
}

function drawCards(ctx: Ctx, pIdx: number, count: number, reason: DrawReason): Card[] {
  const s = ctx.g.state;
  const p = ctx.g.players[pIdx];
  const drawn: Card[] = [];
  for (let i = 0; i < count; i++) {
    if (s.drawPile.length === 0) reshuffle(ctx);
    const card = s.drawPile.pop();
    if (!card) break;
    p.hand.push(card);
    drawn.push(card);
  }
  if (drawn.length > 0) {
    p.calledUno = false;
    if (s.unoWindow?.playerId === p.id) s.unoWindow = undefined;
    emit(ctx, { type: 'draw', actorId: p.id, amount: drawn.length, reason });
  }
  return drawn;
}

function assertTurn(ctx: Ctx, pIdx: number) {
  const s = ctx.g.state;
  if (s.phase === 'choosingColor') fail('CHOOSE_COLOR', 'A colour has to be chosen first.');
  if (s.phase !== 'playing') fail('ROUND_NOT_ACTIVE', 'The round is not in progress.');
  if (s.turnIndex !== pIdx) fail('NOT_YOUR_TURN', "It's not your turn.");
}

function endRound(ctx: Ctx, winnerIdx: number) {
  const { g } = ctx;
  const s = g.state;
  const winner = g.players[winnerIdx];
  s.phase = 'roundOver';
  s.winnerId = winner.id;
  s.unoWindow = undefined;
  s.wild4Pending = undefined;
  s.choosing = undefined;
  s.drawnCardId = null;
  s.pendingDraw = 0;
  s.pendingDrawType = null;
  s.turnSeq++;
  const points: Record<string, number> = {};
  const hands: Record<string, Card[]> = {};
  let gained = 0;
  for (const p of g.players) {
    if (p.id === winner.id) continue;
    points[p.id] = handPoints(p.hand);
    hands[p.id] = [...p.hand];
    gained += points[p.id];
  }
  ctx.roundEnd = { winnerId: winner.id, points, hands, gained };
  emit(ctx, { type: 'roundOver', actorId: winner.id, amount: gained });
}

// ───────────────────────── round setup ─────────────────────────

export function startRound(
  playerIds: string[],
  settings: Settings,
  rng: Rng,
  opts: { startIndex?: number; roundNumber?: number } = {},
): { game: EngineGame; events: GameEvent[] } {
  if (playerIds.length < MIN_PLAYERS || playerIds.length > MAX_PLAYERS) {
    throw new RuleError('BAD_PLAYER_COUNT', `Uno needs ${MIN_PLAYERS}–${MAX_PLAYERS} players.`);
  }
  let pile = shuffle(createDeck(rng), rng);
  const players: EnginePlayer[] = playerIds.map((id) => ({ id, hand: [], calledUno: false }));
  for (let r = 0; r < HAND_SIZE; r++) for (const p of players) p.hand.push(pile.pop()!);

  let first = pile.pop()!;
  while (first.value === 'wild4') {
    pile.push(first);
    pile = shuffle(pile, rng);
    first = pile.pop()!;
  }

  const n = players.length;
  const start = mod(opts.startIndex ?? 0, n);
  const state: GameState = {
    drawPile: pile,
    discardPile: [first],
    currentColor: first.color === 'wild' ? null : first.color,
    turnIndex: start,
    direction: 1,
    pendingDraw: 0,
    pendingDrawType: null,
    phase: 'playing',
    drawnCardId: null,
    roundNumber: opts.roundNumber ?? 1,
    turnSeq: 0,
    lastAction: { type: 'deal', playerId: null, card: first },
  };
  const g: EngineGame = { players, settings: { ...settings }, state };
  const ctx: Ctx = { g, rng, now: 0, events: [{ type: 'deal', actorId: null, card: first }] };
  const firstPlayer = players[start];

  switch (first.value) {
    case 'wild':
      state.phase = 'choosingColor';
      state.choosing = { playerId: firstPlayer.id, reason: 'start', card: first, hadMatch: false };
      break;
    case 'skip':
      emit(ctx, { type: 'skip', actorId: null, targetId: firstPlayer.id });
      advance(ctx, 1);
      break;
    case 'reverse':
      // The dealer (the player before the first player) starts and play goes the other way.
      // With two players this is the same as skipping the first player.
      state.direction = -1;
      emit(ctx, { type: 'reverse', actorId: null });
      state.turnIndex = mod(start - 1, n);
      break;
    case 'draw2':
      emit(ctx, { type: 'draw2', actorId: null, targetId: firstPlayer.id, amount: 2 });
      drawCards(ctx, start, 2, 'effect');
      advance(ctx, 1);
      break;
  }
  return { game: g, events: ctx.events };
}

// ───────────────────────── actions ─────────────────────────

export function applyAction(game: EngineGame, action: Action, rng: Rng, now: number): ActionResult {
  const ctx: Ctx = { g: structuredClone(game), rng, now, events: [] };
  try {
    dispatch(ctx, action);
    return { ok: true, game: ctx.g, events: ctx.events, roundEnd: ctx.roundEnd };
  } catch (err) {
    if (err instanceof RuleError) return { ok: false, code: err.code, message: err.message };
    throw err;
  }
}

function dispatch(ctx: Ctx, action: Action) {
  const s = ctx.g.state;
  if (action.type === 'expireUno') {
    if (s.unoWindow && ctx.now >= s.unoWindow.expiresAt) s.unoWindow = undefined;
    return;
  }
  const pIdx = playerIndex(ctx.g, action.playerId);
  if (pIdx < 0) fail('NOT_IN_GAME', 'You are not in this game.');
  if (s.phase !== 'playing' && s.phase !== 'choosingColor') fail('ROUND_NOT_ACTIVE', 'The round is not in progress.');

  switch (action.type) {
    case 'play':
      return doPlay(ctx, pIdx, action.cardId, action.chosenColor, action.swapTargetId);
    case 'chooseColor':
      return doChooseColor(ctx, pIdx, action.color);
    case 'draw':
      return doDraw(ctx, pIdx);
    case 'pass':
      return doPass(ctx, pIdx);
    case 'uno':
      return doUno(ctx, pIdx);
    case 'catch':
      return doCatch(ctx, pIdx, action.targetId);
    case 'challenge':
      return doChallenge(ctx, pIdx, action.accept);
    case 'jumpIn':
      return doJumpIn(ctx, pIdx, action.cardId);
    case 'timeout':
      return doTimeout(ctx, pIdx);
  }
}

function doPlay(ctx: Ctx, pIdx: number, cardId: string, chosenColor?: Color, swapTargetId?: string) {
  assertTurn(ctx, pIdx);
  const p = ctx.g.players[pIdx];
  const card = p.hand.find((c) => c.id === cardId) ?? fail('NO_CARD', "You don't have that card.");
  if (!playableCardIds(ctx.g, p.id).includes(cardId)) {
    fail('ILLEGAL_MOVE', `You can't play ${describeCard(card)} right now.`);
  }
  commitPlay(ctx, pIdx, card, card.color === 'wild' ? chosenColor : undefined, swapTargetId, 'play');
}

function commitPlay(
  ctx: Ctx,
  pIdx: number,
  card: Card,
  chosenColor: Color | undefined,
  swapTargetId: string | undefined,
  kind: Extract<GameEventType, 'play' | 'jumpIn'>,
) {
  const s = ctx.g.state;
  const p = ctx.g.players[pIdx];
  const prevColor = s.currentColor;

  p.hand = p.hand.filter((c) => c.id !== card.id);
  const hadMatch = card.value === 'wild4' && prevColor !== null && p.hand.some((c) => c.color === prevColor);
  s.discardPile.push(card);
  s.turnIndex = pIdx;
  s.drawnCardId = null;
  if (card.value === 'wild4') s.wild4Pending = undefined; // stacking onto a pending +4 forfeits the challenge
  s.lastAction = { type: kind, playerId: p.id, card };
  emit(ctx, { type: kind, actorId: p.id, card });

  if (p.hand.length === 1) {
    if (!p.calledUno) s.unoWindow = { playerId: p.id, expiresAt: ctx.now + UNO_WINDOW_MS };
  } else {
    p.calledUno = false;
  }

  if (card.color === 'wild') {
    if (p.hand.length > 0) {
      if (!chosenColor) {
        s.phase = 'choosingColor';
        s.currentColor = null;
        s.choosing = { playerId: p.id, reason: card.value as 'wild' | 'wild4', card, hadMatch };
        s.turnSeq++;
        return;
      }
      s.currentColor = chosenColor;
      emit(ctx, { type: 'colorChosen', actorId: p.id, color: chosenColor });
    }
  } else {
    s.currentColor = card.color;
  }
  resolveEffects(ctx, pIdx, card, hadMatch, swapTargetId);
}

function resolveEffects(ctx: Ctx, pIdx: number, card: Card, hadMatch: boolean, swapTargetId?: string) {
  const { g } = ctx;
  const s = g.state;
  const p = g.players[pIdx];
  const n = g.players.length;
  const won = p.hand.length === 0;
  const nextIdx = stepIndex(g, pIdx, 1);
  const next = g.players[nextIdx];

  switch (card.value) {
    case 'skip':
      emit(ctx, { type: 'skip', actorId: p.id, targetId: next.id });
      if (won) return endRound(ctx, pIdx);
      return advance(ctx, 2);

    case 'reverse': {
      s.direction = s.direction === 1 ? -1 : 1;
      emit(ctx, { type: 'reverse', actorId: p.id, targetId: n === 2 ? next.id : undefined });
      if (won) return endRound(ctx, pIdx);
      return advance(ctx, n === 2 ? 2 : 1);
    }

    case 'draw2': {
      if (won || !g.settings.stacking) {
        const amount = s.pendingDraw + 2;
        s.pendingDraw = 0;
        s.pendingDrawType = null;
        emit(ctx, { type: 'draw2', actorId: p.id, targetId: next.id, amount });
        drawCards(ctx, nextIdx, amount, 'effect');
        if (won) return endRound(ctx, pIdx);
        return advance(ctx, 2);
      }
      s.pendingDraw += 2;
      s.pendingDrawType = 'draw2';
      emit(ctx, { type: 'draw2', actorId: p.id, targetId: next.id, amount: s.pendingDraw });
      return advance(ctx, 1);
    }

    case 'wild4': {
      const stackingOnto = s.pendingDraw > 0;
      if (won) {
        const amount = s.pendingDraw + 4;
        s.pendingDraw = 0;
        s.pendingDrawType = null;
        emit(ctx, { type: 'wild4', actorId: p.id, targetId: next.id, amount });
        drawCards(ctx, nextIdx, amount, 'effect');
        return endRound(ctx, pIdx);
      }
      if (g.settings.wild4Challenge && !stackingOnto) {
        s.wild4Pending = { byId: p.id, targetId: next.id, hadMatch };
        s.pendingDraw = 4;
        s.pendingDrawType = 'wild4';
        emit(ctx, { type: 'wild4', actorId: p.id, targetId: next.id, amount: 4 });
        return advance(ctx, 1);
      }
      if (g.settings.stacking) {
        s.pendingDraw += 4;
        s.pendingDrawType = 'wild4';
        emit(ctx, { type: 'wild4', actorId: p.id, targetId: next.id, amount: s.pendingDraw });
        return advance(ctx, 1);
      }
      emit(ctx, { type: 'wild4', actorId: p.id, targetId: next.id, amount: 4 });
      drawCards(ctx, nextIdx, 4, 'effect');
      return advance(ctx, 2);
    }

    case '7': {
      if (!g.settings.sevenZero || won) break;
      let tIdx: number;
      if (swapTargetId) {
        tIdx = playerIndex(g, swapTargetId);
        if (tIdx < 0 || tIdx === pIdx) fail('BAD_TARGET', 'Pick another player to swap hands with.');
      } else {
        // No target given (bots / timeouts): swap with whoever has the fewest cards.
        tIdx = g.players
          .map((pl, i) => ({ i, n: pl.hand.length }))
          .filter((x) => x.i !== pIdx)
          .sort((a, b) => a.n - b.n)[0].i;
      }
      const target = g.players[tIdx];
      [p.hand, target.hand] = [target.hand, p.hand];
      p.calledUno = false;
      target.calledUno = false;
      s.unoWindow = undefined;
      emit(ctx, { type: 'swap', actorId: p.id, targetId: target.id });
      break;
    }

    case '0': {
      if (!g.settings.sevenZero || won) break;
      // Every hand moves to the next player in the current direction.
      const hands = g.players.map((pl) => pl.hand);
      g.players.forEach((pl, i) => {
        pl.hand = hands[stepIndex(g, i, -1)];
        pl.calledUno = false;
      });
      s.unoWindow = undefined;
      emit(ctx, { type: 'rotate', actorId: p.id });
      break;
    }
  }

  if (won) return endRound(ctx, pIdx);
  advance(ctx, 1);
}

function doChooseColor(ctx: Ctx, pIdx: number, color: Color) {
  const s = ctx.g.state;
  const p = ctx.g.players[pIdx];
  if (s.phase !== 'choosingColor' || !s.choosing || s.choosing.playerId !== p.id) {
    fail('NOT_CHOOSING', "You don't need to pick a colour now.");
  }
  const choosing = s.choosing;
  s.phase = 'playing';
  s.choosing = undefined;
  s.currentColor = color;
  s.turnSeq++;
  emit(ctx, { type: 'colorChosen', actorId: p.id, color });
  if (choosing.reason === 'start') return; // starting Wild: the first player now takes their turn
  resolveEffects(ctx, pIdx, choosing.card, choosing.hadMatch);
}

function doDraw(ctx: Ctx, pIdx: number) {
  assertTurn(ctx, pIdx);
  const { g } = ctx;
  const s = g.state;
  if (s.drawnCardId) fail('ALREADY_DREW', 'You already drew — play that card or pass.');
  if (s.wild4Pending) return doChallenge(ctx, pIdx, true);

  if (s.pendingDraw > 0) {
    const amount = s.pendingDraw;
    s.pendingDraw = 0;
    s.pendingDrawType = null;
    drawCards(ctx, pIdx, amount, 'stack');
    return advance(ctx, 1);
  }

  if (g.settings.drawUntilPlayable) {
    let playable: Card | undefined;
    for (;;) {
      const [card] = drawCards(ctx, pIdx, 1, 'turn');
      if (!card) break;
      if (canPlayCard(card, s)) {
        playable = card;
        break;
      }
    }
    mergeTrailingDraws(ctx, g.players[pIdx].id);
    if (playable) s.drawnCardId = playable.id;
    else advance(ctx, 1);
    return;
  }

  const [card] = drawCards(ctx, pIdx, 1, 'turn');
  if (card && canPlayCard(card, s)) s.drawnCardId = card.id;
  else advance(ctx, 1);
}

/** Collapse consecutive single-card draw events into one event with the total. */
function mergeTrailingDraws(ctx: Ctx, playerId: string) {
  const merged: GameEvent[] = [];
  for (const ev of ctx.events) {
    const last = merged[merged.length - 1];
    if (last && ev.type === 'draw' && last.type === 'draw' && ev.actorId === playerId && last.actorId === playerId && ev.reason === 'turn' && last.reason === 'turn') {
      last.amount = (last.amount ?? 0) + (ev.amount ?? 0);
    } else {
      merged.push({ ...ev });
    }
  }
  ctx.events = merged;
}

function doPass(ctx: Ctx, pIdx: number) {
  assertTurn(ctx, pIdx);
  if (!ctx.g.state.drawnCardId) fail('CANT_PASS', 'You can only pass after drawing a playable card.');
  emit(ctx, { type: 'pass', actorId: ctx.g.players[pIdx].id });
  advance(ctx, 1);
}

function doUno(ctx: Ctx, pIdx: number) {
  const s = ctx.g.state;
  const p = ctx.g.players[pIdx];
  if (p.hand.length === 0 || p.hand.length > 2) fail('CANT_UNO', 'You can only call UNO with two cards or fewer.');
  if (p.calledUno) return;
  p.calledUno = true;
  if (s.unoWindow?.playerId === p.id) s.unoWindow = undefined;
  emit(ctx, { type: 'uno', actorId: p.id });
}

function doCatch(ctx: Ctx, pIdx: number, targetId: string) {
  const s = ctx.g.state;
  const catcher = ctx.g.players[pIdx];
  const w = s.unoWindow;
  const tIdx = playerIndex(ctx.g, targetId);
  if (!w || w.playerId !== targetId || ctx.now > w.expiresAt || tIdx < 0 || targetId === catcher.id) {
    fail('NOT_CATCHABLE', 'Too late — nobody to catch.');
  }
  const target = ctx.g.players[tIdx];
  if (target.hand.length !== 1 || target.calledUno) fail('NOT_CATCHABLE', 'Too late — nobody to catch.');
  s.unoWindow = undefined;
  emit(ctx, { type: 'caught', actorId: catcher.id, targetId, amount: 2 });
  drawCards(ctx, tIdx, 2, 'penalty');
}

function doChallenge(ctx: Ctx, pIdx: number, accept: boolean) {
  const { g } = ctx;
  const s = g.state;
  const p = g.players[pIdx];
  const wp = s.wild4Pending;
  if (s.phase !== 'playing' || !wp || wp.targetId !== p.id) fail('NO_CHALLENGE', 'There is nothing to challenge.');
  const amount = s.pendingDraw;
  s.wild4Pending = undefined;
  s.pendingDraw = 0;
  s.pendingDrawType = null;

  if (accept) {
    drawCards(ctx, pIdx, amount, 'effect');
    return advance(ctx, 1);
  }
  const byIdx = playerIndex(g, wp.byId);
  if (wp.hadMatch) {
    // Guilty: the player who played the +4 draws instead, and the challenger plays normally.
    emit(ctx, { type: 'challengeWon', actorId: p.id, targetId: wp.byId, amount: 4 });
    drawCards(ctx, byIdx, 4, 'challenge');
    s.turnSeq++;
    return;
  }
  emit(ctx, { type: 'challengeLost', actorId: p.id, targetId: wp.byId, amount: amount + 2 });
  drawCards(ctx, pIdx, amount + 2, 'challenge');
  advance(ctx, 1);
}

function doJumpIn(ctx: Ctx, pIdx: number, cardId: string) {
  const { g } = ctx;
  const s = g.state;
  if (!g.settings.jumpIn) fail('JUMP_IN_OFF', 'Jump-in is turned off.');
  if (s.phase !== 'playing') fail('ROUND_NOT_ACTIVE', "You can't jump in right now.");
  if (s.turnIndex === pIdx) return doPlay(ctx, pIdx, cardId);
  if (!jumpInCardIds(g, g.players[pIdx].id).includes(cardId)) {
    fail('ILLEGAL_JUMP_IN', 'You can only jump in with a card identical to the top card.');
  }
  const card = g.players[pIdx].hand.find((c) => c.id === cardId)!;
  commitPlay(ctx, pIdx, card, undefined, undefined, 'jumpIn');
}

function doTimeout(ctx: Ctx, pIdx: number) {
  const { g } = ctx;
  const s = g.state;
  const p = g.players[pIdx];
  if (getActorId(g) !== p.id) fail('NOT_YOUR_TURN', "It's not your turn.");
  emit(ctx, { type: 'timeout', actorId: p.id });
  if (s.phase === 'choosingColor') return doChooseColor(ctx, pIdx, bestColor(p.hand));
  if (s.wild4Pending) return doChallenge(ctx, pIdx, true);
  if (s.drawnCardId) return doPass(ctx, pIdx);
  doDraw(ctx, pIdx);
  if (s.phase === 'playing' && s.turnIndex === pIdx && s.drawnCardId) doPass(ctx, pIdx);
}
