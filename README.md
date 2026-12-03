# Uno Nights

Real-time multiplayer card game for 2–5 players, built mainly for phones. One player creates a room and shares the code or link, the others join, and everyone plays on a 3D table (three.js through React Three Fiber). There is also a simple 2D mode.

## Stack

- **shared/**: types, socket event contracts and constants
- **server/**: Node 20+, Express, Socket.IO, zod and nanoid
  - `src/engine/`: pure, deterministic rules engine with an injected RNG, plus the bot
  - `src/rooms/`: room manager (seating, timers, reconnection, bots), `RoomStore` interface (in-memory now, Redis-ready), zod validation and per-player views
- **client/**: React 19, Vite, R3F 9, drei 10, @react-spring/three, zustand and Tailwind 4

The server is authoritative. Clients send intents only, and each player receives a personalized `PlayerView` containing their own hand and opponents' card counts. Other players' hands and the draw-pile order never leave the server.

## Run

```bash
npm install
npm run dev        # server on :3001 + Vite on :5173 (proxies /socket.io)
```

Open http://localhost:5173. To test on a phone, open `http://<your-LAN-IP>:5173`.

```bash
npm test           # engine + Socket.IO integration tests (Vitest)
npm run typecheck
npm run build      # client → client/dist, server → server/dist/index.js
npm start          # serves the built client + sockets on $PORT (default 3001)
```

### Docker

```bash
docker build -t uno-night .
docker run -p 3001:3001 uno-night
```

All state lives in memory, so run a **single instance**, or add a Redis `RoomStore` and the Socket.IO Redis adapter before scaling out.

## Rules and settings

Standard 108-card deck and scoring. These house rules can be toggled in the lobby:

- Stacking
- Draw until playable
- Seven-Zero
- Jump-in
- Wild Draw Four challenge
- Turn timer (15, 30 or 60 seconds)
- Single round or first to 500

UNO catch window: if a player forgets to call UNO, the others have 3 seconds to catch them for +2.

Disconnected players keep their seat for 60 seconds. After that, a bot plays the seat until they return. Rooms with no connected humans are deleted after 30 minutes.

## Dev tools

In dev, add `?debug` to the URL to get a leva panel and the r3f-perf overlay.
