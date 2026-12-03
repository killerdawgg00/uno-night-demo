import type { ChatMessage, RoundResult, Settings } from '@uno/shared';
import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@uno/shared';
import type { EngineGame } from '../engine';

export interface SeatPlayer {
  id: string;
  name: string;
  socketId: string | null;
  connected: boolean;
  score: number;
  isBot: boolean;
  /** A human seat temporarily played by the bot (disconnected for too long). */
  botControlled: boolean;
  token: string;
  disconnectedAt?: number;
}

export interface Room {
  code: string;
  label: string;
  /** This round's chat; emptied when the round ends. */
  chat: ChatMessage[];
  hostId: string;
  players: SeatPlayer[];
  settings: Settings;
  /** Engine state (draw pile, hands, turn…). null while in the lobby. */
  game: EngineGame | null;
  roundNumber: number;
  lastRound?: RoundResult;
  createdAt: number;
  lastActivity: number;
  emptySince?: number;
}

export interface SocketData {
  roomCode?: string;
  playerId?: string;
}

export type IoServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
export type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
