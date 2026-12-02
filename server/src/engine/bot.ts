import type { Card } from '@uno/shared';
import type { Rng } from './deck';
import { bestColor, playableCardIds, playerIndex, stepIndex, type Action, type EngineGame } from './rules';

/**
 * Simple bot. Returns the actions it wants to take, in order (e.g. call UNO, then play).
 * Strategy:
 *  - Play a card if it can. Prefer cards that hurt the next player when they are close to winning,
 *    otherwise shed high-value coloured cards in the colour it holds most of, saving wilds for later.
 *  - Pick the colour it holds most of after a wild.
 *  - Calls UNO most of the time (sometimes forgets, so humans can catch it).
 *  - Challenges a Wild Draw Four occasionally.
 */
export function chooseBotActions(g: EngineGame, botId: string, rng: Rng): Action[] {
  const s = g.state;
  const idx = playerIndex(g, botId);
  if (idx < 0) return [];
  const me = g.players[idx];

  if (s.phase === 'choosingColor') {
    return s.choosing?.playerId === botId ? [{ type: 'chooseColor', playerId: botId, color: bestColor(me.hand) }] : [];
  }
  if (s.phase !== 'playing' || s.turnIndex !== idx) return [];

  const playableIds = new Set(playableCardIds(g, botId));
  const playable = me.hand.filter((c) => playableIds.has(c.id));

  if (s.wild4Pending?.targetId === botId && playable.length === 0) {
    return [{ type: 'challenge', playerId: botId, accept: rng() >= 0.3 }];
  }
  if (playable.length === 0) {
    return [{ type: s.drawnCardId ? 'pass' : 'draw', playerId: botId }];
  }

  const card = pickCard(g, idx, playable, rng);
  const actions: Action[] = [];
  if (me.hand.length === 2 && rng() < 0.85) actions.push({ type: 'uno', playerId: botId });
  const rest = me.hand.filter((c) => c.id !== card.id);
  actions.push({
    type: 'play',
    playerId: botId,
    cardId: card.id,
    chosenColor: card.color === 'wild' ? bestColor(rest) : undefined,
  });
  return actions;
}

function pickCard(g: EngineGame, idx: number, playable: Card[], rng: Rng): Card {
  const me = g.players[idx];
  const next = g.players[stepIndex(g, idx, 1)];
  const nextIsClose = next.hand.length <= 2;
  const colorCount = (color: string) => me.hand.filter((c) => c.color === color).length;
  const fewestOther = Math.min(...g.players.filter((_, i) => i !== idx).map((p) => p.hand.length));

  let best = playable[0];
  let bestScore = -Infinity;
  for (const c of playable) {
    let score: number;
    const isAction = c.value === 'skip' || c.value === 'reverse' || c.value === 'draw2';
    if (c.value === 'wild4') score = me.hand.length <= 2 || nextIsClose ? 60 : 0;
    else if (c.value === 'wild') score = me.hand.length <= 2 ? 40 : 4;
    else if (isAction) score = 22 + (nextIsClose ? 50 : 0);
    else score = 10 + Number(c.value);
    if (c.color !== 'wild') score += colorCount(c.color) * 2;
    if (g.settings.sevenZero && c.value === '7') score += fewestOther < me.hand.length - 1 ? 35 : -25;
    score += rng(); // tie-breaker
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}
