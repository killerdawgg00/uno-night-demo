import { useShallow } from 'zustand/react/shallow';
import type { OpponentView } from '@uno/shared';
import { useStore } from '../store';

/** Opponent name tags for the 3D view, positioned from SeatProjector's screen coordinates. */
export default function SeatTags() {
  const view = useStore((s) => s.view)!;
  const pos = useStore((s) => s.seatScreen);
  return (
    <>
      {view.opponents.map((o) =>
        pos[o.id] ? (
          <div key={o.id} className="absolute" style={{ left: pos[o.id].x, top: pos[o.id].y, transform: 'translate(-50%, -50%)' }}>
            <NameTag opp={o} active={view.actorId === o.id} seatId={o.id} />
          </div>
        ) : null,
      )}
    </>
  );
}

function NameTag({ opp, active, seatId }: { opp: OpponentView; active: boolean; seatId: string }) {
  const badges = useStore(useShallow((st) => st.badges.filter((b) => b.seatId === seatId)));
  const reactions = useStore(useShallow((st) => st.reactions.filter((r) => r.seatId === seatId)));
  const shaking = badges.some((b) => b.kind === 'skip' || b.kind === 'draw');
  return (
    <div className="pointer-events-none relative flex flex-col items-center" >
      {reactions.map((r) => (
        <div key={r.id} className="animate-float-up absolute bottom-full left-1/2 text-3xl">
          {r.emoji}
        </div>
      ))}
      {badges.map((b) => (
        <div
          key={b.id}
          className={`animate-badge absolute -top-10 rounded-full px-3 py-0.5 text-xl font-black shadow-lg ${
            b.kind === 'uno' ? 'font-logo bg-amber-400 text-black' : b.kind === 'skip' ? 'bg-zinc-900 text-red-400' : 'bg-red-600 text-white'
          }`}
        >
          {b.text}
        </div>
      ))}
      <div
        className={`${shaking ? 'animate-shake' : ''} flex items-center gap-1.5 whitespace-nowrap font-name rounded-full px-2.5 py-1 text-sm font-bold leading-tight shadow-lg backdrop-blur ${
          active ? 'bg-amber-400 text-black ring-2 ring-amber-200' : 'bg-black/60 text-white'
        }`}
      >
        <span className={`h-2 w-2 rounded-full ${opp.connected && !opp.botControlled ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
        <span className="max-w-[6.5rem] truncate">
          {opp.name}
          {(opp.isBot || opp.botControlled) && ' 🤖'}
        </span>
        <span className={`rounded-full px-1.5 ${active ? 'bg-black/20' : 'bg-white/15'}`}>{opp.cardCount}</span>
        {opp.calledUno && opp.cardCount === 1 && <span className="font-logo rounded bg-red-600 px-1 text-[10px] text-white">UNO!</span>}
      </div>
    </div>
  );
}

