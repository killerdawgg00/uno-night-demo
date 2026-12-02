import { useState } from 'react';
import { NAME_MAX, ROOM_CODE_LENGTH } from '@uno/shared';
import { actions } from '../net';
import { useStore } from '../store';
import CardFace from './CardFace';

function codeFromPath() {
  const m = location.pathname.match(/^\/join\/([A-Za-z0-9]{4})/);
  return m ? m[1].toUpperCase() : '';
}

export default function Home() {
  const storedName = useStore((s) => s.name);
  const connected = useStore((s) => s.connected);
  const [name, setName] = useState(storedName);
  const [code, setCode] = useState(codeFromPath);
  const [joining, setJoining] = useState(!!codeFromPath());

  const trimmed = name.trim();
  const nameOk = trimmed.length >= 1 && trimmed.length <= NAME_MAX;
  const codeOk = code.length === ROOM_CODE_LENGTH;

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 overflow-y-auto px-6 py-8">
      <div className="flex items-end gap-1">
        <div className="-rotate-12"><CardFace card={{ color: 'red', value: '7' }} size="md" /></div>
        <div className="z-10 -translate-y-2"><CardFace card={{ color: 'wild', value: 'wild' }} size="md" /></div>
        <div className="rotate-12"><CardFace card={{ color: 'blue', value: 'reverse' }} size="md" /></div>
      </div>
      <div className="text-center">
        <h1 className="text-5xl font-black tracking-tight">
          Uno <span className="bg-gradient-to-r from-amber-300 to-pink-400 bg-clip-text text-transparent">Night</span>
        </h1>
        <p className="mt-1 text-white/60">Real-time card nights for 2–5 friends</p>
      </div>

      <div className="w-full max-w-sm space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm text-white/70">Your name</span>
          <input
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ama"
            className="w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-lg outline-none focus:border-amber-300"
            autoComplete="nickname"
          />
        </label>

        {!joining ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              disabled={!nameOk || !connected}
              onClick={() => actions.create(trimmed)}
              className="rounded-xl bg-amber-400 py-3 text-lg font-bold text-black shadow-lg active:scale-95 disabled:opacity-40"
            >
              Create game
            </button>
            <button
              disabled={!nameOk}
              onClick={() => setJoining(true)}
              className="rounded-xl bg-white/15 py-3 text-lg font-bold active:scale-95 disabled:opacity-40"
            >
              Join game
            </button>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (nameOk && codeOk) actions.join(code, trimmed);
            }}
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH))}
              placeholder="CODE"
              inputMode="text"
              autoCapitalize="characters"
              className="w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-center font-mono text-3xl tracking-[0.5em] outline-none focus:border-amber-300"
            />
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setJoining(false)} className="rounded-xl bg-white/10 py-3 font-semibold">
                Back
              </button>
              <button
                type="submit"
                disabled={!nameOk || !codeOk || !connected}
                className="rounded-xl bg-amber-400 py-3 text-lg font-bold text-black active:scale-95 disabled:opacity-40"
              >
                Join
              </button>
            </div>
          </form>
        )}
        {!connected && <p className="text-center text-sm text-white/50">Connecting to server…</p>}
      </div>
    </div>
  );
}
