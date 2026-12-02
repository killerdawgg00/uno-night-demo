import { COLORED_VALUES, COLORS } from '@uno/shared';
import type { Card, CardColor, CardValue } from '@uno/shared';

/** Returns a float in [0, 1). Injected everywhere randomness is needed. */
export type Rng = () => number;

/** Small, fast, seedable PRNG (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates. Returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Builds the 108-card deck. Ids are random (drawn from `rng`) so an id never
 * reveals which card it is.
 */
export function createDeck(rng: Rng): Card[] {
  const used = new Set<string>();
  const newId = () => {
    let id: string;
    do {
      id = 'c';
      for (let i = 0; i < 7; i++) id += ID_CHARS[Math.floor(rng() * ID_CHARS.length)];
    } while (used.has(id));
    used.add(id);
    return id;
  };
  const cards: Card[] = [];
  const add = (color: CardColor, value: CardValue) => cards.push({ id: newId(), color, value });
  for (const color of COLORS) {
    for (const value of COLORED_VALUES) {
      add(color, value);
      if (value !== '0') add(color, value);
    }
  }
  for (let i = 0; i < 4; i++) {
    add('wild', 'wild');
    add('wild', 'wild4');
  }
  return cards;
}
