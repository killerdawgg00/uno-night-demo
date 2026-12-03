import { useEffect, useState } from 'react';
import { socket } from '../lib/socket';
import { actions } from '../net';
import { useStore } from '../store';
import CardFace from './CardFace';

const MAX_MINI = 9;

/** Counts up to `to` once, easing out — the points land like chips being counted. */
function useCountUp(to: number, ms = 700) {
  const [n, setN] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? to : 0));
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(to);
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return n;
}

export default function RoundOver() {
  const view = useStore((s) => s.view)!;
  const room = useStore((s) => s.room)!;
  const result = useStore((s) => s.roundResult) ?? view.lastRound;
  const gained = useCountUp(result?.gained ?? 0);
  if (!result) return null;

  const me = view.you.id;
  const isHost = room.hostId === me;
  const gameOver = view.phase === 'gameOver';
  const target = view.settings.targetScore;
  const nameOf = (id: string) => (id === me ? 'You' : room.players.find((p) => p.id === id)?.name ?? 'Someone');
  const winner = nameOf(result.winnerId);
  const hostName = room.players.find((p) => p.id === room.hostId)?.name ?? 'the host';

  const losers = room.players.filter((p) => p.id !== result.winnerId).sort((a, b) => (result.points[b.id] ?? 0) - (result.points[a.id] ?? 0));
  const standings = [...room.players].sort((a, b) => (result.scores[b.id] ?? 0) - (result.scores[a.id] ?? 0));
  const champion = gameOver ? standings[0] : undefined;

  const title = champion
    ? `${nameOf(champion.id)} ${champion.id === me ? 'win' : 'wins'} the game`
    : `${winner} went out`;

  return (
    <div className="ro-backdrop pointer-events-auto absolute inset-0 z-30 flex flex-col justify-end bg-black/45">
      <section className="ro-sheet mx-auto max-h-[86%] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-[#16132b] px-5 pt-6 shadow-[0_-16px_48px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.07] safe-bottom">
        {/* header: who went out, with the card they went out on */}
        <header className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-white/40">
              {gameOver ? 'Final round' : `Round ${view.roundNumber}`}
            </p>
            <h2 className="mt-1.5 text-[1.9rem] leading-[1.05] text-white">{title}</h2>
            <p className="font-name mt-2 flex items-baseline gap-1.5 text-white/55">
              <span className="text-[1.7rem] leading-none font-extrabold tabular-nums text-amber-300">+{gained}</span>
              <span className="font-semibold">{result.winnerId === me ? 'points to you' : `points to ${winner}`}</span>
            </p>
          </div>
          {view.topCard && (
            <div className="ro-card shrink-0 pt-1" title="Last card played">
              <CardFace card={view.topCard} size="md" />
            </div>
          )}
        </header>

        {/* what everyone was caught holding — this is where the points come from */}
        <ol className="mt-5 border-t border-white/[0.07]">
          {losers.map((p, i) => {
            const hand = result.hands?.[p.id] ?? [];
            return (
              <li key={p.id} className="ro-row flex items-center gap-3 border-b border-white/[0.07] py-3" style={{ animationDelay: `${140 + i * 60}ms` }}>
                <div className="min-w-0 flex-1">
                  <div className="font-name truncate text-[1.05rem] font-bold leading-tight">
                    {p.id === me ? 'You' : p.name}
                  </div>
                  <div className="mt-1.5 flex items-center">
                    {hand.slice(0, MAX_MINI).map((c, k) => (
                      <div key={c.id} className={k ? '-ml-1' : ''} style={{ zIndex: k }}>
                        <CardFace card={c} size="xs" />
                      </div>
                    ))}
                    {hand.length > MAX_MINI && <span className="font-name ml-1.5 text-sm font-semibold text-white/45">+{hand.length - MAX_MINI}</span>}
                  </div>
                </div>
                <div className="font-name w-12 text-right text-xl font-extrabold tabular-nums text-white/85">{result.points[p.id] ?? 0}</div>
              </li>
            );
          })}
        </ol>

        {/* running totals towards the target */}
        {target > 0 && (
          <div className="ro-row mt-4" style={{ animationDelay: `${160 + losers.length * 60}ms` }}>
            <div className="mb-2 flex items-baseline justify-between text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-white/40">
              <span>Standings</span>
              <span>First to {target}</span>
            </div>
            <ul className="space-y-2">
              {standings.map((p) => {
                const total = result.scores[p.id] ?? p.score;
                const lead = p.id === standings[0].id && total > 0;
                return (
                  <li key={p.id} className="font-name grid grid-cols-[5.5rem_1fr_2.75rem] items-center gap-3 text-sm">
                    <span className={`truncate font-bold ${lead ? 'text-amber-300' : 'text-white/80'}`}>{p.id === me ? 'You' : p.name}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <span
                        className={`ro-bar block h-full rounded-full ${lead ? 'bg-amber-300' : 'bg-white/35'}`}
                        style={{ width: `${Math.min(100, (total / target) * 100)}%` }}
                      />
                    </span>
                    <span className="text-right font-bold tabular-nums text-white/80">{total}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="mt-6 grid gap-1">
          {isHost ? (
            <button
              onClick={() => socket.emit(gameOver ? 'game:playAgain' : 'game:nextRound')}
              className="rounded-2xl bg-amber-400 py-3.5 text-lg font-semibold text-[#1a1300] transition-transform duration-150 ease-out active:scale-[0.97]"
            >
              {gameOver ? 'Play again' : 'Deal next round'}
            </button>
          ) : (
            <p className="py-3 text-center text-sm text-white/50">
              Waiting for {hostName} to {gameOver ? 'start a new game' : 'deal the next round'}…
            </p>
          )}
          <button onClick={actions.leave} className="py-3 text-sm font-medium text-white/45 transition-colors hover:text-white/70">
            Leave table
          </button>
        </div>
      </section>
    </div>
  );
}
