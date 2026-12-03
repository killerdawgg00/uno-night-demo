export type Color = 'red' | 'yellow' | 'green' | 'blue';
export type CardColor = Color | 'wild';
export type NumberValue = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type ActionValue = 'skip' | 'reverse' | 'draw2';
export type WildValue = 'wild' | 'wild4';
export type CardValue = NumberValue | ActionValue | WildValue;

export interface Card {
  id: string;
  color: CardColor;
  value: CardValue;
}

export type Phase = 'lobby' | 'playing' | 'choosingColor' | 'roundOver' | 'gameOver';
export type TurnTimerSec = 0 | 15 | 30 | 60;
export type TargetScore = 0 | 500;

export interface Settings {
  stacking: boolean;
  drawUntilPlayable: boolean;
  sevenZero: boolean;
  jumpIn: boolean;
  wild4Challenge: boolean;
  turnTimerSec: TurnTimerSec;
  targetScore: TargetScore;
}

export type GameEventType =
  | 'deal'
  | 'play'
  | 'jumpIn'
  | 'draw'
  | 'pass'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild4'
  | 'colorChosen'
  | 'uno'
  | 'caught'
  | 'challengeWon'
  | 'challengeLost'
  | 'swap'
  | 'rotate'
  | 'reshuffle'
  | 'timeout'
  | 'roundOver';

export type DrawReason = 'turn' | 'stack' | 'effect' | 'penalty' | 'challenge';

export interface GameEvent {
  type: GameEventType;
  actorId: string | null;
  targetId?: string;
  card?: Card;
  amount?: number;
  color?: Color;
  reason?: DrawReason;
}

export interface LastAction {
  type: GameEventType;
  playerId: string | null;
  card?: Card;
}

/** Full authoritative state. Lives on the server only — never sent to clients. */
export interface GameState {
  drawPile: Card[];
  discardPile: Card[];
  currentColor: Color | null;
  turnIndex: number;
  direction: 1 | -1;
  pendingDraw: number;
  pendingDrawType: 'draw2' | 'wild4' | null;
  phase: Phase;
  lastAction?: LastAction;
  turnDeadline?: number;
  unoWindow?: { playerId: string; expiresAt: number };
  /** Set when the current player drew a playable card and may play it or pass. */
  drawnCardId: string | null;
  /** Set while phase === 'choosingColor'. */
  choosing?: { playerId: string; reason: 'start' | 'wild' | 'wild4'; card: Card; hadMatch: boolean };
  /** Set while a Wild Draw Four can be challenged by its target. */
  wild4Pending?: { byId: string; targetId: string; hadMatch: boolean };
  roundNumber: number;
  /** Increments every time the turn moves (used for timers and animations). */
  turnSeq: number;
  winnerId?: string;
}

export interface OpponentView {
  id: string;
  name: string;
  cardCount: number;
  connected: boolean;
  score: number;
  calledUno: boolean;
  isBot: boolean;
  botControlled: boolean;
}

export interface PlayerView {
  roomCode: string;
  roundNumber: number;
  hostId: string;
  you: { id: string; name: string; hand: Card[]; score: number; calledUno: boolean };
  /** Opponents in seat order, starting with the player after you (direction = 1). */
  opponents: OpponentView[];
  topCard: Card | null;
  /** Up to the last 5 discarded cards, oldest first. */
  discardTop: Card[];
  currentColor: Color | null;
  turnPlayerId: string;
  /** Who must act right now (differs from turnPlayerId only while choosing a colour). */
  actorId: string | null;
  direction: 1 | -1;
  drawPileCount: number;
  pendingDraw: number;
  phase: Phase;
  playableCardIds: string[];
  jumpInCardIds: string[];
  canDraw: boolean;
  canPass: boolean;
  drawnCardId: string | null;
  choosingColor: boolean;
  challenge?: { fromId: string; amount: number };
  unoWindow?: { playerId: string; expiresAt: number };
  turnDeadline?: number;
  serverNow: number;
  settings: Settings;
  winnerId?: string;
  lastRound?: RoundResult;
}

export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  isBot: boolean;
  botControlled: boolean;
  score: number;
}

export interface RoomUpdate {
  code: string;
  /** Table name chosen by the host. */
  label: string;
  players: PublicPlayer[];
  hostId: string;
  settings: Settings;
  phase: Phase;
}

export interface RoundResult {
  winnerId: string;
  /** Points left in each loser's hand. */
  points: Record<string, number>;
  /** Cards each loser was left holding (revealed once the round is over). */
  hands: Record<string, Card[]>;
  gained: number;
  scores: Record<string, number>;
}

export interface GameOverPayload {
  winnerId: string;
  scores: Record<string, number>;
}

/** What a join link / typed code shows before you join (GET /api/rooms/:code). */
export interface RoomPreview {
  code: string;
  label: string;
  players: number;
  maxPlayers: number;
  inGame: boolean;
}

export interface ChatMessage {
  from: string;
  name: string;
  text: string;
  at: number;
}

export interface GameErrorPayload {
  code: string;
  message: string;
}
