import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@uno/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// Same origin: Vite proxies /socket.io to the server in dev; Express serves both in prod.
export const socket: GameSocket = io({
  transports: ['websocket', 'polling'],
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});
