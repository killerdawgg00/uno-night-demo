import type { Card, CardValue, Color, Settings } from './types';

export const COLORS: readonly Color[] = ['red', 'yellow', 'green', 'blue'];
export const NUMBER_VALUES: readonly CardValue[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const COLORED_VALUES: readonly CardValue[] = [...NUMBER_VALUES, 'skip', 'reverse', 'draw2'];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const HAND_SIZE = 7;
export const DECK_SIZE = 108;
export const NAME_MAX = 16;
/** Longest table name a host can give their room. */
export const LABEL_MAX = 28;
/** Chat messages a room keeps (cleared at the end of every round). */
export const CHAT_HISTORY = 50;
export const CHAT_MAX = 120;
export const UNO_WINDOW_MS = 3000;
export const DISCONNECT_GRACE_MS = 60_000;
export const NO_TIMER_GRACE_SEC = 30;
export const EMPTY_ROOM_TTL_MS = 30 * 60_000;
export const RATE_LIMIT_PER_SEC = 20;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;

export const REACTIONS = ['👍', '😂', '😮', '😡', '🔥', '🎉'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const TURN_TIMER_OPTIONS = [0, 15, 30, 60] as const;
export const TARGET_SCORE_OPTIONS = [0, 500] as const;

export const DEFAULT_SETTINGS: Settings = {
  stacking: false,
  drawUntilPlayable: false,
  sevenZero: false,
  jumpIn: false,
  wild4Challenge: true,
  turnTimerSec: 0,
  targetScore: 0,
};

export const COLOR_HEX: Record<Color | 'wild', string> = {
  red: '#e53935',
  yellow: '#f9b916',
  green: '#43a047',
  blue: '#1e88e5',
  wild: '#1b1b22',
};

export function cardPoints(card: Card): number {
  switch (card.value) {
    case 'skip':
    case 'reverse':
    case 'draw2':
      return 20;
    case 'wild':
    case 'wild4':
      return 50;
    default:
      return Number(card.value);
  }
}

const VALUE_LABEL: Record<CardValue, string> = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  skip: 'Skip',
  reverse: 'Reverse',
  draw2: 'Draw Two',
  wild: 'Wild',
  wild4: 'Wild Draw Four',
};

export function describeCard(card: Pick<Card, 'color' | 'value'>): string {
  if (card.color === 'wild') return VALUE_LABEL[card.value];
  const color = card.color[0].toUpperCase() + card.color.slice(1);
  return `${color} ${VALUE_LABEL[card.value]}`;
}
