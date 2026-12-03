import { useShallow } from 'zustand/react/shallow';
import { COLOR_HEX, type OpponentView } from '@uno/shared';
import { actions } from '../net';
import { useStore } from '../store';
import CardFace from './CardFace';

/** Simple 2D mode: the same PlayerView rendered as flat HTML/CSS. Also the no-WebGL fallback. */
export default function Board2D() {
  const view = useStore((s) => s.view)!;
  const myTurn = view.actorId === view.you.id && view.phase === 'playing';
  const playable = new Set([...view.playableCardIds, ...view.jumpInCardIds]);
  const ring = view.currentColor ? COLOR_HEX[view.currentColor] : 'rgba(255,255,255,0.3)';

  return (
    <div className="flex h-full flex-col bg-[radial-gradient(ellipse_at_center,#1f7a4f_0%,#0f3d29_70%,#0d0b1e_100%)] pt-20">
      <div className="flex flex-wrap justify-center gap-2 px-2">
        {view.opponents.map((o) => (
          <OpponentChip key={o.id} opp={o} active={view.actorId === o.id} />
        ))}
      </div>

      <div className="flex flex-1 items-center justify-center gap-8">
        <button onClick={actions.draw} disabled={!view.canDraw} className={`relative rounded-xl ${view.canDraw ? 'ring-4 ring-amber-300' : ''}`}>
          <CardFace card={{ color: 'wild', value: 'wild' }} back size="lg" />
          <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-xs text-white/60">{view.drawPileCount}</span>
        </button>
        <div className="rounded-2xl p-1.5" style={{ boxShadow: `0 0 0 5px ${ring}, 0 0 24px ${ring}` }}>
          {view.topCard && <CardFace card={view.topCard} size="lg" />}
        </div>
        <div className="text-4xl text-white/70">{view.direction === 1 ? '↻' : '↺'}</div>
      </div>

      <div className="relative pb-[env(safe-area-inset-bottom)]">
        <MyBadges />
        <div className="flex gap-1.5 overflow-x-auto px-4 pb-5 pt-4">
          {view.you.hand.map((card) => (
            <button key={card.id} onClick={() => actions.tapCard(card)} className="shrink-0 transition active:scale-95">
              <CardFace card={card} size="lg" raised={playable.has(card.id)} dim={myTurn && !playable.has(card.id)} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function OpponentChip({ opp, active }: { opp: OpponentView; active: boolean }) {
  const badges = useStore(useShallow((s) => s.badges.filter((b) => b.seatId === opp.id)));
  const reactions = useStore(useShallow((s) => s.reactions.filter((r) => r.seatId === opp.id)));
  return (
    <div className={`relative rounded-xl px-3 py-2 text-sm ${active ? 'bg-amber-400 text-black' : 'bg-black/45'}`}>
      {reactions.map((r) => (
        <div key={r.id} className="animate-float-up absolute bottom-full left-1/2 text-2xl">
          {r.emoji}
        </div>
      ))}
      {badges.map((b) => (
        <div key={b.id} className={`animate-badge absolute -top-7 left-1/2 -ml-8 w-16 rounded-full text-center font-black ${b.kind === 'uno' ? 'font-logo bg-amber-400 text-black' : 'bg-red-600 text-white'}`}>
          {b.text}
        </div>
      ))}
      <div className="font-name flex items-center gap-1.5 text-base font-bold leading-tight">
        <span className={`h-2 w-2 rounded-full ${opp.connected && !opp.botControlled ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
        <span className="max-w-[7rem] truncate">{opp.name}</span>
        {(opp.isBot || opp.botControlled) && '🤖'}
      </div>
      <div className="mt-1 flex items-center gap-1">
        <span className="text-lg">🂠</span>
        <span className="font-name text-base font-bold">{opp.cardCount}</span>
        {opp.calledUno && opp.cardCount === 1 && <span className="font-logo ml-1 rounded bg-red-600 px-1 text-[10px] text-white">UNO!</span>}
      </div>
    </div>
  );
}

function MyBadges() {
  const me = useStore((s) => s.session?.playerId);
  const badges = useStore(useShallow((s) => s.badges.filter((b) => b.seatId === me)));
  const reactions = useStore(useShallow((s) => s.reactions.filter((r) => r.seatId === me)));
  return (
    <div className="pointer-events-none absolute inset-x-0 -top-6 flex justify-center">
      {reactions.map((r) => (
        <div key={r.id} className="animate-float-up absolute left-1/2 text-3xl">
          {r.emoji}
        </div>
      ))}
      {badges.map((b) => (
        <div key={b.id} className={`animate-badge absolute rounded-full px-3 text-xl font-black ${b.kind === 'uno' ? 'font-logo bg-amber-400 text-black' : 'bg-red-600'}`}>
          {b.text}
        </div>
      ))}
    </div>
  );
}
