import type {
  ChatMessage,
  Color,
  GameErrorPayload,
  GameEvent,
  GameOverPayload,
  PlayerView,
  RoomUpdate,
  RoundResult,
  Settings,
} from './types';

/** Client → server. Every payload is validated with zod on the server. */
export interface ClientToServerEvents {
  'room:create': (p: { name: string; label?: string }) => void;
  'room:label': (p: { label: string }) => void;
  'room:join': (p: { code: string; name: string }) => void;
  'room:rejoin': (p: { code: string; playerId: string; token: string }) => void;
  'room:leave': () => void;
  'room:kick': (p: { playerId: string }) => void;
  'room:settings': (p: Partial<Settings>) => void;
  'room:addBot': () => void;
  'room:removeBot': (p: { playerId: string }) => void;
  'game:start': () => void;
  'game:nextRound': () => void;
  'game:playAgain': () => void;
  'game:play': (p: { cardId: string; chosenColor?: Color; swapTargetId?: string }) => void;
  'game:chooseColor': (p: { color: Color }) => void;
  'game:draw': () => void;
  'game:pass': () => void;
  'game:uno': () => void;
  'game:catch': (p: { targetId: string }) => void;
  'game:challenge': (p: { accept: boolean }) => void;
  'game:jumpIn': (p: { cardId: string }) => void;
  'chat:send': (p: { text: string }) => void;
  'react:send': (p: { emoji: string }) => void;
}

/** Server → client. */
export interface ServerToClientEvents {
  'room:joined': (p: { roomCode: string; playerId: string; token: string }) => void;
  'room:update': (p: RoomUpdate) => void;
  'room:kicked': (p: { reason: string }) => void;
  'game:state': (p: PlayerView) => void;
  'game:event': (p: GameEvent) => void;
  'game:error': (p: GameErrorPayload) => void;
  'game:roundOver': (p: RoundResult) => void;
  'game:over': (p: GameOverPayload) => void;
  'chat:message': (p: ChatMessage) => void;
  /** Sent on join/rejoin: the room's messages so far this round. */
  'chat:history': (p: ChatMessage[]) => void;
  /** The round ended: everyone's chat is wiped. */
  'chat:cleared': () => void;
  'react:show': (p: { from: string; emoji: string }) => void;
}

export type ClientEventName = keyof ClientToServerEvents;
export type ServerEventName = keyof ServerToClientEvents;

export const CLIENT_EVENTS = [
  'room:create',
  'room:label',
  'room:join',
  'room:rejoin',
  'room:leave',
  'room:kick',
  'room:settings',
  'room:addBot',
  'room:removeBot',
  'game:start',
  'game:nextRound',
  'game:playAgain',
  'game:play',
  'game:chooseColor',
  'game:draw',
  'game:pass',
  'game:uno',
  'game:catch',
  'game:challenge',
  'game:jumpIn',
  'chat:send',
  'react:send',
] as const satisfies readonly ClientEventName[];
