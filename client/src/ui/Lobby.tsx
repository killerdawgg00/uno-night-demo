import { useState } from 'react';
import { LABEL_MAX, MAX_PLAYERS, MIN_PLAYERS, TARGET_SCORE_OPTIONS, TURN_TIMER_OPTIONS, type Settings } from '@uno/shared';
import { socket } from '../lib/socket';
import { actions } from '../net';
import { toast, useStore } from '../store';
import { ChatThread } from './Chat';

const TOGGLES: { key: keyof Settings; label: string; hint: string }[] = [
  { key: 'stacking', label: 'Stacking', hint: '+2 on +2, +4 on +4' },
  { key: 'drawUntilPlayable', label: 'Draw until playable', hint: 'Keep drawing until you can play' },
  { key: 'sevenZero', label: 'Seven-Zero', hint: '7 swaps hands, 0 rotates them' },
  { key: 'jumpIn', label: 'Jump-in', hint: 'Play an identical card out of turn' },
  { key: 'wild4Challenge', label: 'Wild +4 challenge', hint: 'Challenge an illegal +4' },
];

function legacyCopy(text: string) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('copy failed');
}

export default function Lobby() {
  const room = useStore((s) => s.room)!;
  const me = useStore((s) => s.session?.playerId);
  const isHost = room.hostId === me;
  const s = room.settings;
  const set = (patch: Partial<Settings>) => socket.emit('room:settings', patch);
  const inviteUrl = `${location.origin}/join/${room.code}`;

  const share = async () => {
    const data = { title: room.label, text: `Join "${room.label}" on Uno Nights! Code: ${room.code}`, url: inviteUrl };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share(data);
        return;
      } catch (err) {
        if ((err as Error).name === 'AbortError') return; // share sheet dismissed
      }
    }
    // navigator.clipboard only exists on secure origins (https / localhost).
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(inviteUrl);
      else legacyCopy(inviteUrl);
      toast('Invite link copied!', 'good');
    } catch {
      toast(`Share this link: ${inviteUrl}`, 'info', 8000);
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-md flex-col gap-4 overflow-y-auto px-4 py-6 safe-bottom">
      <div className="flex items-center justify-between">
        <button onClick={actions.leave} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
          ← Leave
        </button>
        <span className="text-sm text-white/50">Lobby</span>
      </div>

      <div className="rounded-2xl bg-white/5 p-5 text-center">
        <TableName label={room.label} editable={isHost} />
        <div className="mt-4 text-xs uppercase tracking-widest text-white/45">Room code</div>
        <div className="my-1 font-mono text-5xl font-black tracking-[0.25em] text-amber-300">{room.code}</div>
        <button onClick={share} className="mt-2 rounded-xl bg-amber-400 px-5 py-2.5 font-bold text-black active:scale-95">
          Copy invite link
        </button>
      </div>

      <section className="rounded-2xl bg-white/5 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">
            Players <span className="font-name text-white/50">{room.players.length}/{MAX_PLAYERS}</span>
          </h2>
          {isHost && room.players.length < MAX_PLAYERS && (
            <button onClick={() => socket.emit('room:addBot')} className="rounded-lg bg-white/10 px-3 py-1 text-sm">
              + Add bot
            </button>
          )}
        </div>
        <ul className="space-y-1.5">
          {room.players.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2">
              <span className={`h-2.5 w-2.5 rounded-full ${p.connected ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
              <span className="font-name flex-1 truncate text-lg font-semibold">
                {p.name}
                {p.id === me && <span className="text-white/40"> (you)</span>}
              </span>
              {p.isBot && <span className="rounded bg-sky-500/30 px-1.5 text-xs">BOT</span>}
              {p.id === room.hostId && <span className="rounded bg-amber-400/30 px-1.5 text-xs">👑 HOST</span>}
              {isHost && p.id !== me && (
                <button
                  onClick={() => (p.isBot ? socket.emit('room:removeBot', { playerId: p.id }) : socket.emit('room:kick', { playerId: p.id }))}
                  className="ml-1 rounded px-2 text-white/50 hover:text-red-400"
                  aria-label={`Remove ${p.name}`}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-white/5 p-4">
        <h2 className="mb-2 font-bold">Table chat</h2>
        <ChatThread listClass="max-h-44" />
      </section>

      <section className="rounded-2xl bg-white/5 p-4">
        <h2 className="mb-2 font-bold">
          House rules {!isHost && <span className="text-sm font-normal text-white/40">(host decides)</span>}
        </h2>
        <div className="space-y-1">
          {TOGGLES.map((t) => (
            <label key={t.key} className={`flex items-center gap-3 rounded-lg px-1 py-1.5 ${isHost ? 'cursor-pointer' : 'opacity-80'}`}>
              <input
                type="checkbox"
                className="h-5 w-5 accent-amber-400"
                checked={s[t.key] as boolean}
                disabled={!isHost}
                onChange={(e) => set({ [t.key]: e.target.checked })}
              />
              <span className="flex-1">
                <span className="block text-sm font-medium">{t.label}</span>
                <span className="block text-xs text-white/45">{t.hint}</span>
              </span>
            </label>
          ))}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <label className="text-sm">
              <span className="mb-1 block text-white/60">Turn timer</span>
              <select
                disabled={!isHost}
                value={s.turnTimerSec}
                onChange={(e) => set({ turnTimerSec: Number(e.target.value) as Settings['turnTimerSec'] })}
                className="w-full rounded-lg bg-white/10 px-2 py-2"
              >
                {TURN_TIMER_OPTIONS.map((o) => (
                  <option key={o} value={o} className="bg-zinc-900">
                    {o === 0 ? 'Off' : `${o} s`}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-white/60">Game length</span>
              <select
                disabled={!isHost}
                value={s.targetScore}
                onChange={(e) => set({ targetScore: Number(e.target.value) as Settings['targetScore'] })}
                className="w-full rounded-lg bg-white/10 px-2 py-2"
              >
                {TARGET_SCORE_OPTIONS.map((o) => (
                  <option key={o} value={o} className="bg-zinc-900">
                    {o === 0 ? 'Single round' : `First to ${o}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {isHost ? (
        <button
          disabled={room.players.length < MIN_PLAYERS}
          onClick={() => socket.emit('game:start')}
          className="rounded-2xl bg-emerald-500 py-4 text-xl font-black shadow-lg active:scale-95 disabled:opacity-40"
        >
          {room.players.length < MIN_PLAYERS ? 'Waiting for players…' : 'Start game'}
        </button>
      ) : (
        <div className="py-3 text-center text-white/60">Waiting for the host to start…</div>
      )}
    </div>
  );
}

/** The table's name; the host can tap to rename it. */
function TableName({ label, editable }: { label: string; editable: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <div className="flex flex-col items-center gap-1">
        <h1 className="max-w-full break-words text-[1.75rem] leading-tight">{label}</h1>
        {editable && (
          <button onClick={() => setDraft(label)} className="text-xs font-medium text-white/45 underline-offset-2 hover:text-white/70 hover:underline">
            Rename table
          </button>
        )}
      </div>
    );
  }
  const save = () => {
    const t = draft.replace(/\s+/g, ' ').trim();
    if (t && t !== label) actions.setLabel(t);
    setDraft(null);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input
        autoFocus
        value={draft}
        maxLength={LABEL_MAX}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
        aria-label="Table name"
        className="font-heading w-full rounded-xl bg-black/30 px-3 py-2 text-center text-2xl outline-none ring-1 ring-amber-300/60"
      />
      <p className="mt-1 text-xs text-white/40">Enter to save · Esc to cancel</p>
    </form>
  );
}
