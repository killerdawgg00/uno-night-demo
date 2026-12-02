import { socket } from '../lib/socket';
import { actions } from '../net';
import { useStore } from '../store';

export default function RoundOver() {
  const view = useStore((s) => s.view)!;
  const room = useStore((s) => s.room)!;
  const result = useStore((s) => s.roundResult) ?? view.lastRound;
  const me = view.you.id;
  const isHost = room.hostId === me;
  const gameOver = view.phase === 'gameOver';
  if (!result) return null;

  const players = [...room.players].sort((a, b) => (result.scores[b.id] ?? 0) - (result.scores[a.id] ?? 0));
  const champion = gameOver ? players[0] : undefined;
  const winnerName = result.winnerId === me ? 'You' : room.players.find((p) => p.id === result.winnerId)?.name ?? 'Someone';

  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="animate-pop-in w-full max-w-sm rounded-3xl bg-zinc-900/95 p-5 shadow-2xl ring-1 ring-white/10">
        <div className="text-center">
          <div className="text-5xl">{gameOver ? '🏆' : '🎉'}</div>
          <h2 className="mt-1 text-2xl font-black">
            {gameOver && champion
              ? `${champion.id === me ? 'You win' : `${champion.name} wins`} the game!`
              : `${winnerName} ${result.winnerId === me ? 'win' : 'wins'} the round!`}
          </h2>
          <p className="text-white/60">+{result.gained} points</p>
        </div>
        <table className="mt-4 w-full text-sm">
          <thead className="text-white/50">
            <tr>
              <th className="py-1 text-left font-medium">Player</th>
              <th className="py-1 text-right font-medium">In hand</th>
              <th className="py-1 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id} className={`border-t border-white/10 ${p.id === result.winnerId ? 'text-amber-300' : ''}`}>
                <td className="py-1.5">
                  {p.id === result.winnerId && '👑 '}
                  {p.name}
                  {p.id === me && <span className="text-white/40"> (you)</span>}
                </td>
                <td className="py-1.5 text-right">{p.id === result.winnerId ? '—' : result.points[p.id] ?? 0}</td>
                <td className="py-1.5 text-right font-bold">{result.scores[p.id] ?? p.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {view.settings.targetScore > 0 && !gameOver && (
          <p className="mt-2 text-center text-xs text-white/50">First to {view.settings.targetScore} wins</p>
        )}
        <div className="mt-5 grid gap-2">
          {isHost ? (
            gameOver ? (
              <button onClick={() => socket.emit('game:playAgain')} className="rounded-xl bg-emerald-500 py-3 text-lg font-black active:scale-95">
                Play again
              </button>
            ) : (
              <button onClick={() => socket.emit('game:nextRound')} className="rounded-xl bg-emerald-500 py-3 text-lg font-black active:scale-95">
                Next round
              </button>
            )
          ) : (
            <p className="py-2 text-center text-white/60">Waiting for the host…</p>
          )}
          <button onClick={actions.leave} className="rounded-xl bg-white/10 py-2.5 font-semibold">
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
