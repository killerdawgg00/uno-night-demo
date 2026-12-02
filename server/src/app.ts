import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Server } from 'socket.io';
import { RoomManager, type ManagerOptions } from './rooms/manager';
import type { IoServer } from './rooms/types';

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
