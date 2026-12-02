import { useStore } from './store';
import Home from './ui/Home';
import Lobby from './ui/Lobby';
import Game from './ui/Game';
import Toasts from './ui/Toasts';

export default function App() {
  const room = useStore((s) => s.room);
  const view = useStore((s) => s.view);
  const connected = useStore((s) => s.connected);
  const rejoining = useStore((s) => s.rejoining);

  let screen;
  if (!room) screen = rejoining && !connected ? <Splash text="Connecting…" /> : rejoining ? <Splash text="Rejoining your game…" /> : <Home />;
  else if (room.phase === 'lobby' || !view) screen = <Lobby />;
  else screen = <Game />;

  return (
    <div className="relative h-full w-full overflow-hidden">
      {screen}
      <Toasts />
      {!connected && room && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center safe-top">
          <div className="rounded-full bg-amber-500/90 px-4 py-1 text-sm font-semibold text-black shadow">Reconnecting…</div>
        </div>
      )}
    </div>
  );
}

function Splash({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="animate-pulse text-lg text-white/70">{text}</div>
    </div>
  );
}
