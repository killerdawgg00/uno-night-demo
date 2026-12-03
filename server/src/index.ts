import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';

const here = path.dirname(fileURLToPath(import.meta.url));
// Works from both server/src (dev) and server/dist (prod build).
const clientDist = path.resolve(here, '../../client/dist');
const port = Number(process.env.PORT ?? 3001);

const { httpServer, manager } = createApp({ clientDist });
httpServer.listen(port, () => {
  console.log(`Uno Nights server listening on http://localhost:${port}`);
});

const shutdown = () => {
  manager.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
