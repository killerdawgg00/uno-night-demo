import { useEffect, useState, type CSSProperties } from 'react';
import { LABEL_MAX, NAME_MAX, ROOM_CODE_LENGTH, type Card, type RoomPreview } from '@uno/shared';
import { actions } from '../net';
import { useStore } from '../store';
import CardFace from './CardFace';

function codeFromPath() {
  const m = location.pathname.match(/^\/join\/([A-Za-z0-9]{4})/);
  return m ? m[1].toUpperCase() : '';
}

/** Looks up a typed/linked room code so the joiner sees the table's name first. */
function useRoomPreview(code: string) {
  const [state, setState] = useState<{ code: string; preview: RoomPreview | null } | null>(null);
  useEffect(() => {
    if (code.length !== ROOM_CODE_LENGTH) return;
    const ctrl = new AbortController();
    fetch(`/api/rooms/${code}`, { signal: ctrl.signal })
      .then(async (r) => setState({ code, preview: r.ok ? ((await r.json()) as RoomPreview) : null }))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [code]);
  return state?.code === code ? state : null;
}

// Bulbs on the string of lights across the top (x in %, colour).
const BULBS = ['#ff4d5e', '#ffc93c', '#3ddc84', '#3da5ff', '#ff4d5e', '#ffc93c', '#3ddc84', '#3da5ff', '#ff4d5e', '#ffc93c', '#3ddc84'];
const sag = (x: number) => 14 + 26 * Math.sin((x / 100) * Math.PI); // y of the wire at x%

// Soft glowing orbs drifting in the background.
const ORBS = [
  { c: '#ff3b5c', x: 12, y: 30, s: 220, d: 0 },
  { c: '#ffb703', x: 85, y: 22, s: 180, d: -4 },
  { c: '#22c55e', x: 78, y: 78, s: 240, d: -8 },
  { c: '#3b82f6', x: 18, y: 82, s: 260, d: -12 },
  { c: '#c026d3', x: 50, y: 55, s: 300, d: -6 },
];

const FAN: { card: Pick<Card, 'color' | 'value'>; rot: number; glow: string }[] = [
  { card: { color: 'red', value: '7' }, rot: -16, glow: '#ff3b5c' },
  { card: { color: 'yellow', value: 'skip' }, rot: -6, glow: '#ffc93c' },
  { card: { color: 'wild', value: 'wild' }, rot: 4, glow: '#c026d3' },
  { card: { color: 'blue', value: 'reverse' }, rot: 14, glow: '#3da5ff' },
];

export default function Home() {
  const storedName = useStore((s) => s.name);
  const connected = useStore((s) => s.connected);
  const [name, setName] = useState(storedName);
  const [code, setCode] = useState(codeFromPath);
  const [mode, setMode] = useState<'menu' | 'create' | 'join'>(codeFromPath() ? 'join' : 'menu');
  const [label, setLabel] = useState('');
  const lookup = useRoomPreview(code);
  const preview = lookup?.preview;

  const trimmed = name.trim();
  const nameOk = trimmed.length >= 1 && trimmed.length <= NAME_MAX;
  const codeOk = code.length === ROOM_CODE_LENGTH;
  const roomOpen = !!preview && !preview.inGame && preview.players < preview.maxPlayers;
  const labelText = label.replace(/\s+/g, ' ').trim();

  return (
    <div className="home relative flex h-full flex-col items-center overflow-y-auto overflow-x-hidden px-6 pb-8">
      {/* ── background lights ── */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {ORBS.map((o, i) => (
          <div
            key={i}
            className="home-orb"
            style={{ '--c': o.c, left: `${o.x}%`, top: `${o.y}%`, width: o.s, height: o.s, animationDelay: `${o.d}s` } as CSSProperties}
          />
        ))}
        <svg className="absolute inset-x-0 top-0 h-28 w-full" viewBox="0 0 100 60" preserveAspectRatio="none">
          <path
            d={`M -2 ${sag(-2)} ${Array.from({ length: 21 }, (_, i) => `L ${i * 5} ${sag(i * 5)}`).join(' ')} L 102 ${sag(102)}`}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="0.6"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="absolute inset-x-0 top-0 h-28">
          {BULBS.map((c, i) => {
            const x = 4 + (i * 92) / (BULBS.length - 1);
            return (
              <span
                key={i}
                className="home-bulb"
                style={{ '--c': c, left: `${x}%`, top: `${(sag(x) / 60) * 100}%`, animationDelay: `${(i * 0.37) % 2.2}s` } as CSSProperties}
              />
            );
          })}
        </div>
      </div>

      {/* ── hero ── */}
      <div className="relative z-10 mt-[max(5.5rem,13vh)] flex flex-col items-center">
        <div className="relative mb-2 flex h-36 items-end justify-center">
          {FAN.map((f, i) => (
            <div
              key={i}
              className="home-card -mx-3"
              style={{ '--r': `${f.rot}deg`, '--g': f.glow, animationDelay: `${i * -0.8}s`, zIndex: i === 2 ? 2 : 1 } as CSSProperties}
            >
              <CardFace card={f.card} size="md" />
            </div>
          ))}
        </div>

        <h1 className="text-center leading-none" aria-label="Uno Nights">
          <span aria-hidden className="neon-white font-logo block text-6xl sm:text-7xl">UNO</span>
          <span aria-hidden className="neon-pink font-logo mt-2 block text-[2.6rem] tracking-[0.08em] sm:text-6xl">
            NIGH<span className="neon-flicker">T</span>S
          </span>
        </h1>
        <p className="mt-4 text-center text-sm text-white/60">Card nights with friends · 2–5 players · no sign-up</p>
      </div>

      {/* ── form ── */}
      <div className="relative z-10 mt-7 w-full max-w-sm rounded-3xl bg-white/[0.06] p-5 shadow-2xl ring-1 ring-white/10 backdrop-blur-md">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-white/55">Your name</span>
          <input
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ama"
            className="glow-input w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-lg outline-none"
            autoComplete="nickname"
          />
        </label>

        {mode === 'menu' && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              disabled={!nameOk || !connected}
              onClick={() => setMode('create')}
              className="glow-btn rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 py-3 text-lg font-black text-black active:scale-95 disabled:opacity-40"
            >
              Create game
            </button>
            <button
              disabled={!nameOk}
              onClick={() => setMode('join')}
              className="glow-outline rounded-xl py-3 text-lg font-bold active:scale-95 disabled:opacity-40"
            >
              Join game
            </button>
          </div>
        )}

        {mode === 'create' && (
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (nameOk && connected) actions.create(trimmed, labelText || undefined);
            }}
          >
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-white/55">Name your table</span>
              <input
                autoFocus
                value={label}
                maxLength={LABEL_MAX}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={`${trimmed || 'Your'}'s table`}
                className="glow-input w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-lg outline-none"
              />
              <span className="mt-1 block text-xs text-white/40">Friends see this name when they open your invite. You can change it in the lobby.</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setMode('menu')} className="rounded-xl bg-white/10 py-3 font-semibold active:scale-95">
                Back
              </button>
              <button
                type="submit"
                disabled={!nameOk || !connected}
                className="glow-btn rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 py-3 text-lg font-black text-black active:scale-95 disabled:opacity-40"
              >
                Create
              </button>
            </div>
          </form>
        )}

        {mode === 'join' && (
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (nameOk && codeOk && roomOpen) actions.join(code, trimmed);
            }}
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH))}
              placeholder="CODE"
              inputMode="text"
              autoCapitalize="characters"
              aria-label="Room code"
              className="glow-input w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-center font-mono text-3xl tracking-[0.5em] text-amber-200 outline-none"
            />
            {codeOk && (
              <div className="min-h-[3rem] rounded-xl bg-black/25 px-4 py-2.5 text-center" aria-live="polite">
                {!lookup ? (
                  <span className="text-sm text-white/40">Looking up table…</span>
                ) : !preview ? (
                  <span className="text-sm text-red-300/90">No table with that code.</span>
                ) : (
                  <>
                    <div className="truncate text-lg font-semibold text-white">{preview.label}</div>
                    <div className="font-name text-sm text-white/50">
                      {preview.inGame
                        ? 'Game in progress, wait for the next one'
                        : preview.players >= preview.maxPlayers
                          ? 'Table is full'
                          : `${preview.players}/${preview.maxPlayers} players waiting`}
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setMode('menu')} className="rounded-xl bg-white/10 py-3 font-semibold active:scale-95">
                Back
              </button>
              <button
                type="submit"
                disabled={!nameOk || !codeOk || !connected || !roomOpen}
                className="glow-btn rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 py-3 text-lg font-black text-black active:scale-95 disabled:opacity-40"
              >
                Join
              </button>
            </div>
          </form>
        )}
        <p className="mt-3 flex items-center justify-center gap-2 text-xs text-white/45">
          <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'animate-pulse bg-amber-400'}`} />
          {connected ? 'Server online' : 'Connecting to server…'}
        </p>
      </div>
    </div>
  );
}
