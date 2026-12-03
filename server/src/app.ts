import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Server } from 'socket.io';
import { RoomManager, type ManagerOptions } from './rooms/manager';
import type { IoServer } from './rooms/types';
import { MAX_PLAYERS, ROOM_CODE_LENGTH, type RoomPreview } from '@uno/shared';

export function createApp(opts: { clientDist?: string; manager?: ManagerOptions } = {}) {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = createServer(app);
  const io: IoServer = new Server(httpServer, {
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 16_000,
    cors: process.env.NODE_ENV === 'production' ? undefined : { origin: true },
  });
  const manager = new RoomManager(io, opts.manager).attach();

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, rooms: manager.store.all().length });
  });

  // What a join link shows before joining: the table's name and how full it is.
  const codeRe = new RegExp(`^[A-Za-z0-9]{${ROOM_CODE_LENGTH}}$`);
  app.get('/api/rooms/:code', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const code = req.params.code;
    const room = codeRe.test(code) ? manager.store.get(code.toUpperCase()) : undefined;
    if (!room) return void res.status(404).json({ error: 'ROOM_NOT_FOUND' });
    const preview: RoomPreview = {
      code: room.code,
      label: room.label,
      players: room.players.length,
      maxPlayers: MAX_PLAYERS,
      inGame: !!room.game,
    };
    res.json(preview);
  });

  const dist = opts.clientDist;
  if (dist && fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    // SPA fallback (e.g. /join/ABCD).
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  return { app, httpServer, io, manager };
}
