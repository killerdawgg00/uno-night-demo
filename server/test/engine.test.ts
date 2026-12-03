import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Card, type CardValue, type Color, type Settings } from '@uno/shared';
import {
  applyAction,
  canPlayCard,
  chooseBotActions,
  createDeck,
  getActorId,
  playableCardIds,
  seededRng,
  shuffle,
  startRound,
  type Action,
  type EngineGame,
} from '../src/engine';

let nextId = 0;
const c = (color: Card['color'], value: CardValue): Card => ({ id: `t${nextId++}`, color, value });

function makeGame(opts: {
  hands: Card[][];
  top: Card;
  color?: Color;
  drawPile?: Card[];
  settings?: Partial<Settings>;
  turn?: number;
  direction?: 1 | -1;
}): EngineGame {
  return {
    players: opts.hands.map((hand, i) => ({ id: `p${i}`, hand, calledUno: false })),
    settings: { ...DEFAULT_SETTINGS, ...opts.settings },
    state: {
      drawPile: opts.drawPile ?? Array.from({ length: 20 }, () => c('green', '5')),
      discardPile: [opts.top],
      currentColor: opts.color ?? (opts.top.color === 'wild' ? 'red' : opts.top.color),
      turnIndex: opts.turn ?? 0,
      direction: opts.direction ?? 1,
      pendingDraw: 0,
      pendingDrawType: null,
      phase: 'playing',
      drawnCardId: null,
      roundNumber: 1,
      turnSeq: 0,
    },
  };
}

const rng = seededRng(42);

function act(g: EngineGame, action: Action, now = 1000): EngineGame {
  const res = applyAction(g, action, rng, now);
  if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
  return res.game;
}

function actResult(g: EngineGame, action: Action, now = 1000) {
  return applyAction(g, action, rng, now);
}

const allCards = (g: EngineGame) => [
  ...g.state.drawPile,
  ...g.state.discardPile,
  ...g.players.flatMap((p) => p.hand),
];

describe('deck', () => {
  it('has 108 cards with the right composition and unique ids', () => {
    const deck = createDeck(seededRng(1));
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((d) => d.id)).size).toBe(108);
    for (const color of ['red', 'yellow', 'green', 'blue'] as const) {
      const cs = deck.filter((d) => d.color === color);
      expect(cs).toHaveLength(25);
      expect(cs.filter((d) => d.value === '0')).toHaveLength(1);
      expect(cs.filter((d) => d.value === '7')).toHaveLength(2);
      expect(cs.filter((d) => d.value === 'skip')).toHaveLength(2);
      expect(cs.filter((d) => d.value === 'reverse')).toHaveLength(2);
      expect(cs.filter((d) => d.value === 'draw2')).toHaveLength(2);
    }
    expect(deck.filter((d) => d.value === 'wild')).toHaveLength(4);
    expect(deck.filter((d) => d.value === 'wild4')).toHaveLength(4);
  });

  it('shuffles deterministically with a seed', () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    expect(shuffle(items, seededRng(7))).toEqual(shuffle(items, seededRng(7)));
    expect(shuffle(items, seededRng(7))).not.toEqual(shuffle(items, seededRng(8)));
    expect([...shuffle(items, seededRng(7))].sort((a, b) => a - b)).toEqual(items);
  });
});

describe('startRound', () => {
  it('deals 7 cards each, conserves the deck and never starts on a Wild Draw Four', () => {
    for (let seed = 0; seed < 300; seed++) {
      const { game } = startRound(['a', 'b', 'c'], DEFAULT_SETTINGS, seededRng(seed));
      expect(game.state.discardPile[0].value).not.toBe('wild4');
      expect(allCards(game)).toHaveLength(108);
      const handSizes = game.players.map((p) => p.hand.length);
      const top = game.state.discardPile[0];
      if (top.value !== 'draw2') expect(handSizes).toEqual([7, 7, 7]);
    }
  });

  const findSeed = (value: CardValue) => {
    for (let seed = 0; seed < 5000; seed++) {
      const { game } = startRound(['a', 'b', 'c'], DEFAULT_SETTINGS, seededRng(seed));
      if (game.state.discardPile[0].value === value) return seed;
    }
    throw new Error('no seed');
  };

  it('starting Skip skips the first player', () => {
    const { game } = startRound(['a', 'b', 'c'], DEFAULT_SETTINGS, seededRng(findSeed('skip')));
    expect(game.state.turnIndex).toBe(1);
  });

  it('starting Reverse flips direction and the dealer starts', () => {
    const { game } = startRound(['a', 'b', 'c'], DEFAULT_SETTINGS, seededRng(findSeed('reverse')));
    expect(game.state.direction).toBe(-1);
    expect(game.state.turnIndex).toBe(2);
  });

  it('starting Draw Two makes the first player draw 2 and lose their turn', () => {
    const { game } = startRound(['a', 'b', 'c'], DEFAULT_SETTINGS, seededRng(findSeed('draw2')));
    expect(game.players[0].hand).toHaveLength(9);
    expect(game.state.turnIndex).toBe(1);
  });

  it('starting Wild lets the first player choose the colour, then they play', () => {
    let { game } = startRound(['a', 'b', 'c'], DEFAULT_SETTINGS, seededRng(findSeed('wild')));
    expect(game.state.phase).toBe('choosingColor');
    expect(getActorId(game)).toBe('a');
    game = act(game, { type: 'chooseColor', playerId: 'a', color: 'blue' });
    expect(game.state.currentColor).toBe('blue');
    expect(game.state.turnIndex).toBe(0);
    expect(game.state.phase).toBe('playing');
  });
});

describe('playability', () => {
  it('matches colour, value or wild', () => {
    const g = makeGame({ hands: [[], []], top: c('red', '5') });
    expect(canPlayCard(c('red', '9'), g.state)).toBe(true);
    expect(canPlayCard(c('blue', '5'), g.state)).toBe(true);
    expect(canPlayCard(c('wild', 'wild'), g.state)).toBe(true);
    expect(canPlayCard(c('wild', 'wild4'), g.state)).toBe(true);
    expect(canPlayCard(c('blue', '6'), g.state)).toBe(false);
  });

  it('rejects illegal plays and out-of-turn plays', () => {
    const bad = c('blue', '6');
    const g = makeGame({ hands: [[bad, c('red', '1')], [c('red', '2')]], top: c('red', '5') });
    expect(actResult(g, { type: 'play', playerId: 'p0', cardId: bad.id })).toMatchObject({ ok: false, code: 'ILLEGAL_MOVE' });
    expect(actResult(g, { type: 'play', playerId: 'p1', cardId: g.players[1].hand[0].id })).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' });
  });
});

describe('action cards', () => {
  it('Skip skips the next player', () => {
    const skip = c('red', 'skip');
    let g = makeGame({ hands: [[skip, c('red', '1')], [c('red', '2')], [c('red', '3')]], top: c('red', '5') });
    g = act(g, { type: 'play', playerId: 'p0', cardId: skip.id });
    expect(g.state.turnIndex).toBe(2);
  });

  it('Reverse acts like Skip with two players', () => {
    const rev = c('red', 'reverse');
    let g = makeGame({ hands: [[rev, c('red', '1')], [c('red', '2')]], top: c('red', '5') });
    g = act(g, { type: 'play', playerId: 'p0', cardId: rev.id });
    expect(g.state.turnIndex).toBe(0);
  });

  it('Reverse flips direction with three players', () => {
    const rev = c('red', 'reverse');
    let g = makeGame({ hands: [[rev, c('red', '1')], [c('red', '2')], [c('red', '3')]], top: c('red', '5') });
    g = act(g, { type: 'play', playerId: 'p0', cardId: rev.id });
    expect(g.state.direction).toBe(-1);
    expect(g.state.turnIndex).toBe(2);
  });

  it('Draw Two makes the next player draw 2 and lose their turn', () => {
    const d2 = c('red', 'draw2');
    let g = makeGame({ hands: [[d2, c('red', '1')], [c('blue', '2')], [c('red', '3')]], top: c('red', '5') });
    g = act(g, { type: 'play', playerId: 'p0', cardId: d2.id });
    expect(g.players[1].hand).toHaveLength(3);
    expect(g.state.turnIndex).toBe(2);
  });

  it('stacking adds up Draw Twos; the first player who cannot stack draws the total', () => {
    const a = c('red', 'draw2');
    const b = c('blue', 'draw2');
    let g = makeGame({
      hands: [[a, c('red', '1')], [b, c('blue', '2')], [c('green', '3')]],
      top: c('red', '5'),
      settings: { stacking: true },
    });
    g = act(g, { type: 'play', playerId: 'p0', cardId: a.id });
    expect(g.state.pendingDraw).toBe(2);
    expect(playableCardIds(g, 'p1')).toEqual([b.id]);
    g = act(g, { type: 'play', playerId: 'p1', cardId: b.id });
    expect(g.state.pendingDraw).toBe(4);
    expect(playableCardIds(g, 'p2')).toEqual([]);
    g = act(g, { type: 'draw', playerId: 'p2' });
    expect(g.players[2].hand).toHaveLength(5);
    expect(g.state.pendingDraw).toBe(0);
    expect(g.state.turnIndex).toBe(0);
  });

  it('Wild needs a colour: goes to choosingColor when none is given', () => {
    const w = c('wild', 'wild');
    let g = makeGame({ hands: [[w, c('red', '1')], [c('blue', '2')]], top: c('red', '5') });
    g = act(g, { type: 'play', playerId: 'p0', cardId: w.id });
    expect(g.state.phase).toBe('choosingColor');
    expect(actResult(g, { type: 'draw', playerId: 'p1' }).ok).toBe(false);
    g = act(g, { type: 'chooseColor', playerId: 'p0', color: 'green' });
    expect(g.state.currentColor).toBe('green');
    expect(g.state.turnIndex).toBe(1);
  });
});

describe('Wild Draw Four', () => {
  const setup = (playerHasMatch: boolean) => {
    const w4 = c('wild', 'wild4');
    const hand = [w4, playerHasMatch ? c('red', '1') : c('blue', '1'), c('yellow', '1')];
    const g = makeGame({
      hands: [hand, [c('green', '2'), c('green', '3')], [c('green', '4')]],
      top: c('red', '5'),
      settings: { wild4Challenge: true },
    });
    return act(g, { type: 'play', playerId: 'p0', cardId: w4.id, chosenColor: 'green' });
  };

  it('without challenge: next player draws 4 and loses their turn', () => {
    const w4 = c('wild', 'wild4');
    let g = makeGame({ hands: [[w4, c('red', '1')], [c('green', '2')], [c('green', '4')]], top: c('red', '5'), settings: { wild4Challenge: false } });
    g = act(g, { type: 'play', playerId: 'p0', cardId: w4.id, chosenColor: 'green' });
    expect(g.players[1].hand).toHaveLength(5);
    expect(g.state.turnIndex).toBe(2);
  });

  it('accepting draws 4 and skips', () => {
    let g = setup(true);
    g = act(g, { type: 'challenge', playerId: 'p1', accept: true });
    expect(g.players[1].hand).toHaveLength(6);
    expect(g.state.turnIndex).toBe(2);
  });

  it('successful challenge: the player who played it draws 4, challenger keeps their turn', () => {
    let g = setup(true);
    g = act(g, { type: 'challenge', playerId: 'p1', accept: false });
    expect(g.players[0].hand).toHaveLength(6);
    expect(g.players[1].hand).toHaveLength(2);
    expect(g.state.turnIndex).toBe(1);
  });

  it('failed challenge: challenger draws 6 and loses their turn', () => {
    let g = setup(false);
    g = act(g, { type: 'challenge', playerId: 'p1', accept: false });
    expect(g.players[1].hand).toHaveLength(8);
    expect(g.state.turnIndex).toBe(2);
  });
});

describe('drawing', () => {
  it('draws 1; an unplayable card ends the turn', () => {
    let g = makeGame({ hands: [[c('blue', '1')], [c('blue', '2')]], top: c('red', '5'), drawPile: [c('green', '9')] });
    g = act(g, { type: 'draw', playerId: 'p0' });
    expect(g.players[0].hand).toHaveLength(2);
    expect(g.state.turnIndex).toBe(1);
  });

  it('a playable drawn card can be played or passed', () => {
    const drawn = c('red', '9');
    let g = makeGame({ hands: [[c('blue', '1')], [c('blue', '2')]], top: c('red', '5'), drawPile: [drawn] });
    g = act(g, { type: 'draw', playerId: 'p0' });
    expect(g.state.turnIndex).toBe(0);
    expect(g.state.drawnCardId).toBe(drawn.id);
    expect(actResult(g, { type: 'draw', playerId: 'p0' })).toMatchObject({ ok: false, code: 'ALREADY_DREW' });
    const passed = act(g, { type: 'pass', playerId: 'p0' });
    expect(passed.state.turnIndex).toBe(1);
    const played = act(g, { type: 'play', playerId: 'p0', cardId: drawn.id });
    expect(played.state.discardPile.at(-1)!.id).toBe(drawn.id);
  });

  it('drawUntilPlayable keeps drawing until a playable card appears', () => {
    const playable = c('red', '9');
    let g = makeGame({
      hands: [[c('blue', '1')], [c('blue', '2')]],
      top: c('red', '5'),
      drawPile: [playable, c('green', '1'), c('green', '2'), c('yellow', '3')],
      settings: { drawUntilPlayable: true },
    });
    g = act(g, { type: 'draw', playerId: 'p0' });
    expect(g.players[0].hand).toHaveLength(5);
    expect(g.state.drawnCardId).toBe(playable.id);
  });

  it('reshuffles the discard pile (except the top card) when the draw pile is empty', () => {
    let g = makeGame({ hands: [[c('blue', '1')], [c('blue', '2')]], top: c('red', '5'), drawPile: [] });
    const old = [c('wild', 'wild'), c('green', '1'), c('green', '2')];
    const top = g.state.discardPile[0];
    g.state.discardPile = [...old, top];
    g = act(g, { type: 'draw', playerId: 'p0' });
    expect(g.state.discardPile).toEqual([top]);
    expect(g.state.drawPile.length + 1).toBe(old.length);
  });
});

describe('house rules', () => {
  it('Seven-Zero: 7 swaps hands with the chosen player', () => {
    const seven = c('red', '7');
    const p0 = [seven, c('red', '1'), c('red', '2')];
    const p2Hand = [c('blue', '1')];
    let g = makeGame({ hands: [p0, [c('blue', '9'), c('blue', '8')], p2Hand], top: c('red', '5'), settings: { sevenZero: true } });
    g = act(g, { type: 'play', playerId: 'p0', cardId: seven.id, swapTargetId: 'p2' });
    expect(g.players[0].hand.map((x) => x.id)).toEqual(p2Hand.map((x) => x.id));
    expect(g.players[2].hand).toHaveLength(2);
  });

  it('Seven-Zero: 0 rotates all hands in the current direction', () => {
    const zero = c('red', '0');
    const h1 = [c('blue', '1')];
    const h2 = [c('blue', '2'), c('blue', '3')];
    let g = makeGame({ hands: [[zero, c('red', '1')], h1, h2], top: c('red', '5'), settings: { sevenZero: true } });
    const h0After = g.players[0].hand.filter((x) => x.id !== zero.id).map((x) => x.id);
    g = act(g, { type: 'play', playerId: 'p0', cardId: zero.id });
    expect(g.players[1].hand.map((x) => x.id)).toEqual(h0After);
    expect(g.players[2].hand.map((x) => x.id)).toEqual(h1.map((x) => x.id));
    expect(g.players[0].hand.map((x) => x.id)).toEqual(h2.map((x) => x.id));
  });

  it('Jump-in: identical card out of turn, play continues from the jumper', () => {
    const same = c('red', '5');
    let g = makeGame({
      hands: [[c('blue', '1'), c('blue', '2')], [c('green', '2'), c('green', '3')], [same, c('green', '4')], [c('green', '6')]],
      top: c('red', '5'),
      settings: { jumpIn: true },
    });
    expect(actResult(g, { type: 'jumpIn', playerId: 'p1', cardId: g.players[1].hand[0].id }).ok).toBe(false);
    g = act(g, { type: 'jumpIn', playerId: 'p2', cardId: same.id });
    expect(g.state.turnIndex).toBe(3);
  });

  it('Jump-in is refused when the setting is off', () => {
    const same = c('red', '5');
    const g = makeGame({ hands: [[c('blue', '1')], [same, c('blue', '2')], [c('blue', '3')]], top: c('red', '5') });
    expect(actResult(g, { type: 'jumpIn', playerId: 'p1', cardId: same.id })).toMatchObject({ ok: false, code: 'JUMP_IN_OFF' });
  });
});

describe('UNO', () => {
  it('forgetting UNO opens a catch window; catching makes the player draw 2', () => {
    const card = c('red', '1');
    let g = makeGame({ hands: [[card, c('blue', '1')], [c('green', '2')]], top: c('red', '5') });
    g = act(g, { type: 'play', playerId: 'p0', cardId: card.id }, 1000);
    expect(g.state.unoWindow).toEqual({ playerId: 'p0', expiresAt: 4000 });
    expect(actResult(g, { type: 'catch', playerId: 'p1', targetId: 'p0' }, 4001).ok).toBe(false);
    g = act(g, { type: 'catch', playerId: 'p1', targetId: 'p0' }, 2500);
    expect(g.players[0].hand).toHaveLength(3);
    expect(g.state.unoWindow).toBeUndefined();
  });

  it('calling UNO before playing prevents the catch', () => {
    const card = c('red', '1');
    let g = makeGame({ hands: [[card, c('blue', '1')], [c('green', '2')]], top: c('red', '5') });
    g = act(g, { type: 'uno', playerId: 'p0' });
    g = act(g, { type: 'play', playerId: 'p0', cardId: card.id });
    expect(g.state.unoWindow).toBeUndefined();
    expect(actResult(g, { type: 'catch', playerId: 'p1', targetId: 'p0' }).ok).toBe(false);
  });

  it('UNO cannot be called with 3+ cards', () => {
    const g = makeGame({ hands: [[c('red', '1'), c('red', '2'), c('red', '3')], [c('green', '2')]], top: c('red', '5') });
    expect(actResult(g, { type: 'uno', playerId: 'p0' })).toMatchObject({ ok: false, code: 'CANT_UNO' });
  });
});

describe('round end', () => {
  it('scores opponents’ hands for the winner', () => {
    const last = c('red', '1');
    let g = makeGame({
      hands: [[last], [c('blue', '9'), c('wild', 'wild'), c('green', 'skip')], [c('yellow', '3')]],
      top: c('red', '5'),
    });
    const res = applyAction(g, { type: 'play', playerId: 'p0', cardId: last.id }, rng, 0);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    g = res.game;
    expect(g.state.phase).toBe('roundOver');
    expect(res.roundEnd).toMatchObject({ winnerId: 'p0', points: { p1: 79, p2: 3 }, gained: 82 });
    expect(res.ok && Object.keys(res.roundEnd!.hands).sort()).toEqual(['p1', 'p2']);
  });

  it('a final Draw Two still makes the next player draw first', () => {
    const last = c('red', 'draw2');
    const res = applyAction(
      makeGame({ hands: [[last], [c('blue', '9')], [c('yellow', '3')]], top: c('red', '5'), settings: { stacking: true } }),
      { type: 'play', playerId: 'p0', cardId: last.id },
      rng,
      0,
    );
    expect(res.ok && res.game.players[1].hand.length).toBe(3);
    expect(res.ok && res.roundEnd?.points.p1).toBe(9 + 10);
  });
});

describe('timeout', () => {
  it('draws for the player and passes the turn', () => {
    let g = makeGame({ hands: [[c('blue', '1')], [c('blue', '2')]], top: c('red', '5'), drawPile: [c('red', '9')] });
    g = act(g, { type: 'timeout', playerId: 'p0' });
    expect(g.players[0].hand).toHaveLength(2);
    expect(g.state.turnIndex).toBe(1);
  });
});

describe('full games with bots (invariants)', () => {
  const configs: Partial<Settings>[] = [
    {},
    { stacking: true },
    { drawUntilPlayable: true },
    { sevenZero: true, jumpIn: true },
    { stacking: true, wild4Challenge: false, sevenZero: true, drawUntilPlayable: true },
  ];
  it('plays 100 rounds to completion without losing or duplicating cards', () => {
    for (let seed = 0; seed < 100; seed++) {
      const r = seededRng(seed);
      const settings = { ...DEFAULT_SETTINGS, ...configs[seed % configs.length] };
      const ids = ['a', 'b', 'c', 'd', 'e'].slice(0, 2 + (seed % 4));
      let { game } = startRound(ids, settings, r, { startIndex: seed });
      let steps = 0;
      while (game.state.phase === 'playing' || game.state.phase === 'choosingColor') {
        const actor = getActorId(game)!;
        const actions = chooseBotActions(game, actor, r);
        expect(actions.length).toBeGreaterThan(0);
        for (const a of actions) {
          const res = applyAction(game, a, r, steps);
          if (!res.ok) throw new Error(`seed ${seed}: ${res.code} ${res.message}`);
          game = res.game;
        }
        const cards = allCards(game);
        expect(cards).toHaveLength(108);
        expect(new Set(cards.map((x) => x.id)).size).toBe(108);
        if (++steps > 5000) throw new Error(`seed ${seed}: game did not finish`);
      }
      expect(game.state.phase).toBe('roundOver');
      expect(game.players.some((p) => p.hand.length === 0)).toBe(true);
    }
  });
});
