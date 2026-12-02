import { useShallow } from 'zustand/react/shallow';
import { useEffect, useRef, useState } from 'react';
import { CHAT_MAX, COLOR_HEX, COLORS, REACTIONS, type PlayerView } from '@uno/shared';
import { actions } from '../net';
import { nameOf, serverNow, setPrefs, useStore } from '../store';
import RoundOver from './RoundOver';
import SeatTags from './SeatTags';

export default function Overlay({ is2d }: { is2d: boolean }) {
  const view = useStore((s) => s.view)!;
  const ended = view.phase === 'roundOver' || view.phase === 'gameOver';
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {!is2d && <SeatTags />}
      <TopBar view={view} />
      {!ended && <StatusBanner view={view} />}
      {!ended && <ActionColumn view={view} />}
      <SocialColumn />
      {!is2d && <MyFx />}
      <ColorPicker view={view} />
      <SevenPicker view={view} />
      <ChallengePrompt view={view} />
      {ended && <RoundOver />}
    </div>
  );
}

// ───────────────────────── top bar ─────────────────────────

function useCountdown(deadline?: number) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!deadline) return setLeft(null);
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - serverNow()) / 1000)));
    tick();
    const h = setInterval(tick, 250);
    return () => clearInterval(h);
  }, [deadline]);
  return left;
}

function TopBar({ view }: { view: PlayerView }) {
  const [open, setOpen] = useState(false);
  const sound = useStore((s) => s.sound);
  const mode2d = useStore((s) => s.mode2d);
  const webgl = useStore((s) => s.webgl);
  const left = useCountdown(view.turnDeadline);
  return (
    <div className="pointer-events-auto absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-3 safe-top">
      <div className="rounded-lg bg-black/50 px-2.5 py-1 font-mono text-sm font-bold tracking-widest backdrop-blur">{view.roomCode}</div>
      <div className="flex items-center gap-2">
        {view.settings.targetScore > 0 && (
          <div className="rounded-lg bg-black/50 px-2 py-1 text-xs backdrop-blur">
            Round {view.roundNumber} · {view.you.score}/{view.settings.targetScore}
          </div>
        )}
        {left !== null && (
          <div className={`rounded-lg px-2 py-1 font-mono text-sm font-bold ${left <= 5 ? 'bg-red-600' : 'bg-black/50'}`}>⏱ {left}s</div>
        )}
      </div>
      <div className="relative">
        <button onClick={() => setOpen((o) => !o)} className="rounded-lg bg-black/50 px-3 py-1 text-lg backdrop-blur" aria-label="Menu">
          ☰
        </button>
        {open && (
          <div className="animate-pop-in absolute right-0 mt-2 w-48 overflow-hidden rounded-xl bg-zinc-900/95 text-sm shadow-xl ring-1 ring-white/10">
            <button className="block w-full px-4 py-3 text-left hover:bg-white/10" onClick={() => { setPrefs({ sound: !sound }); setOpen(false); }}>
              {sound ? '🔊 Sound on' : '🔇 Sound off'}
            </button>
            <button
              disabled={!webgl}
              className="block w-full px-4 py-3 text-left hover:bg-white/10 disabled:opacity-40"
              onClick={() => { setPrefs({ mode2d: !mode2d }); setOpen(false); }}
            >
              {mode2d || !webgl ? '🧊 Switch to 3D' : '🃏 Simple 2D mode'}
            </button>
            <button
              className="block w-full px-4 py-3 text-left text-red-400 hover:bg-white/10"
              onClick={() => {
                if (confirm('Leave this game? A bot will take your seat.')) actions.leave();
              }}
            >
              🚪 Leave game
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBanner({ view }: { view: PlayerView }) {
  const mine = view.actorId === view.you.id;
  let text: string;
  if (view.phase === 'choosingColor') text = mine ? 'Pick a colour' : `${nameOf(view.actorId)} is picking a colour…`;
  else if (mine && view.pendingDraw > 0 && !view.challenge) text = `Stack a card or draw ${view.pendingDraw}`;
  else if (mine && view.canPass) text = 'Play the card you drew, or pass';
  else if (mine) text = view.playableCardIds.length ? 'Your turn!' : 'Your turn — draw a card';
  else text = `${nameOf(view.actorId)}'s turn`;
  return (
    <div className="absolute inset-x-0 top-12 flex justify-center">
      <div className={`rounded-full px-4 py-1 text-sm font-bold shadow ${mine ? 'bg-amber-400 text-black' : 'bg-black/45 text-white/90'}`}>
        {view.direction === 1 ? '↻' : '↺'} {text}
      </div>
    </div>
  );
}

// ───────────────────────── actions ─────────────────────────

function ActionColumn({ view }: { view: PlayerView }) {
  const mine = view.actorId === view.you.id;
  const cards = view.you.hand.length;
  const canCallUno = cards > 0 && cards <= 2 && !view.you.calledUno;
  const pulse = mine && cards === 2 && view.playableCardIds.length > 0 && !view.you.calledUno;
  const target = view.unoWindow && view.unoWindow.playerId !== view.you.id ? view.unoWindow : undefined;
  const [, force] = useState(0);
  useEffect(() => {
    if (!target) return;
    const h = setTimeout(() => force((x) => x + 1), Math.max(0, target.expiresAt - serverNow()) + 50);
    return () => clearTimeout(h);
  }, [target]);
  const catchable = target && target.expiresAt > serverNow();
  const catchMs = target ? Math.max(0, target.expiresAt - serverNow()) : 0;

  return (
    <div className="pointer-events-auto absolute right-3 bottom-[30%] flex flex-col items-end gap-2.5">
      {catchable && (
        <button
          onClick={() => actions.catchPlayer(target.playerId)}
          className="animate-pop-in relative overflow-hidden rounded-2xl bg-red-600 px-5 py-3 text-lg font-black shadow-xl active:scale-95"
        >
          🚨 Catch {nameOf(target.playerId)}!
          <span
            key={target.expiresAt}
            className="absolute inset-x-0 bottom-0 h-1 origin-left bg-white/80"
            style={{ animation: `catch-bar ${catchMs}ms linear forwards` }}
          />
        </button>
      )}
      {view.canPass && (
        <button onClick={actions.pass} className="rounded-2xl bg-zinc-800/90 px-5 py-2.5 font-bold shadow-lg ring-1 ring-white/20 active:scale-95">
          Pass ⏭
        </button>
      )}
      {view.canDraw && !view.challenge && (
        <button onClick={actions.draw} className="rounded-2xl bg-sky-600/90 px-5 py-2.5 font-bold shadow-lg active:scale-95">
          {view.pendingDraw > 0 ? `Draw ${view.pendingDraw}` : 'Draw'}
        </button>
      )}
      <button
        onClick={actions.uno}
        disabled={!canCallUno}
        className={`h-20 w-20 rounded-full border-4 border-white bg-gradient-to-br from-red-500 to-red-700 text-xl font-black italic shadow-2xl transition active:scale-90 disabled:opacity-35 ${
          pulse ? 'animate-uno' : ''
        } ${view.you.calledUno ? 'ring-4 ring-emerald-400' : ''}`}
      >
        UNO!
      </button>
    </div>
  );
}

// ───────────────────────── reactions & chat ─────────────────────────

function SocialColumn() {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const chatOpen = useStore((s) => s.chatOpen);
  const unread = useStore((s) => s.unreadChat);
  return (
    <div className="pointer-events-auto absolute left-3 bottom-[30%] flex flex-col items-start gap-2">
      {emojiOpen && (
        <div className="animate-pop-in grid grid-cols-3 gap-1 rounded-2xl bg-black/70 p-1.5 backdrop-blur">
          {REACTIONS.map((e) => (
            <button
              key={e}
              className="h-11 w-11 rounded-xl text-2xl active:scale-90 hover:bg-white/10"
              onClick={() => {
                actions.react(e);
                setEmojiOpen(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <button onClick={() => setEmojiOpen((o) => !o)} className="h-11 w-11 rounded-full bg-black/55 text-xl backdrop-blur active:scale-90">
          😊
        </button>
        <button
          onClick={() => useStore.setState({ chatOpen: !chatOpen, unreadChat: 0 })}
          className="relative h-11 w-11 rounded-full bg-black/55 text-xl backdrop-blur active:scale-90"
        >
          💬
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-xs font-bold">{unread}</span>
          )}
        </button>
      </div>
      {chatOpen && <ChatPanel />}
    </div>
  );
}

function ChatPanel() {
  const chat = useStore((s) => s.chat);
  const me = useStore((s) => s.session?.playerId);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat]);
  return (
    <div className="animate-pop-in w-72 max-w-[80vw] rounded-2xl bg-black/75 p-2 backdrop-blur">
      <div ref={listRef} className="mb-2 max-h-40 space-y-1 overflow-y-auto text-sm">
        {chat.length === 0 && <div className="text-white/40">Say hi 👋</div>}
        {chat.map((m, i) => (
          <div key={i}>
            <span className={`font-semibold ${m.from === me ? 'text-amber-300' : 'text-sky-300'}`}>{m.name}:</span> <span className="break-words">{m.text}</span>
          </div>
        ))}
      </div>
      <form
        className="flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          const t = text.trim();
          if (t) actions.chat(t);
          setText('');
        }}
      >
        <input
          value={text}
          maxLength={CHAT_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message…"
          className="min-w-0 flex-1 rounded-lg bg-white/10 px-2 py-1.5 text-sm outline-none"
        />
        <button className="rounded-lg bg-amber-400 px-3 text-sm font-bold text-black">Send</button>
      </form>
    </div>
  );
}

/** Badges/reactions targeting me (my seat is under the hand, so show them in HTML). */
function MyFx() {
  const me = useStore((s) => s.session?.playerId);
  const badges = useStore(useShallow((s) => s.badges.filter((b) => b.seatId === me)));
  const reactions = useStore(useShallow((s) => s.reactions.filter((r) => r.seatId === me)));
  return (
    <div className="absolute inset-x-0 bottom-[34%] flex justify-center">
      <div className="relative">
        {reactions.map((r) => (
          <div key={r.id} className="animate-float-up absolute bottom-0 left-1/2 text-4xl">
            {r.emoji}
          </div>
        ))}
        {badges.map((b) => (
          <div
            key={b.id}
            className={`animate-badge absolute -left-10 bottom-0 w-20 rounded-full py-1 text-center text-2xl font-black shadow-xl ${
              b.kind === 'uno' ? 'bg-amber-400 text-black' : b.kind === 'skip' ? 'bg-zinc-900 text-red-400' : 'bg-red-600'
            }`}
          >
            {b.text}
          </div>
        ))}
      </div>
    </div>
  );
}

// ───────────────────────── modals ─────────────────────────

function Modal({ children }: { children: React.ReactNode }) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="animate-pop-in w-full max-w-xs rounded-3xl bg-zinc-900/95 p-5 text-center shadow-2xl ring-1 ring-white/10">{children}</div>
    </div>
  );
}

function ColorPicker({ view }: { view: PlayerView }) {
  const pendingWild = useStore((s) => s.pendingWild);
  if (!pendingWild && !view.choosingColor) return null;
  return (
    <Modal>
      <h3 className="mb-4 text-xl font-black">Pick a colour</h3>
      <div className="grid grid-cols-2 gap-3">
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => actions.chooseColor(c)}
            className="h-24 rounded-2xl text-lg font-bold capitalize shadow-lg ring-white active:scale-95 hover:ring-4"
            style={{ background: COLOR_HEX[c] }}
          >
            {c}
          </button>
        ))}
      </div>
      {pendingWild && (
        <button onClick={() => useStore.setState({ pendingWild: null })} className="mt-4 text-sm text-white/60">
          Cancel
        </button>
      )}
    </Modal>
  );
}

function SevenPicker({ view }: { view: PlayerView }) {
  const pendingSeven = useStore((s) => s.pendingSeven);
  if (!pendingSeven) return null;
  return (
    <Modal>
      <h3 className="mb-1 text-xl font-black">Swap hands with…</h3>
      <p className="mb-4 text-sm text-white/60">Seven-Zero: pick a player</p>
      <div className="space-y-2">
        {view.opponents.map((o) => (
          <button
            key={o.id}
            onClick={() => actions.chooseSwapTarget(o.id)}
            className="flex w-full items-center justify-between rounded-xl bg-white/10 px-4 py-3 font-semibold active:scale-95 hover:bg-white/20"
          >
            <span>{o.name}</span>
            <span className="rounded-full bg-white/15 px-2 text-sm">{o.cardCount} cards</span>
          </button>
        ))}
      </div>
      <button onClick={() => useStore.setState({ pendingSeven: null })} className="mt-4 text-sm text-white/60">
        Cancel
      </button>
    </Modal>
  );
}

function ChallengePrompt({ view }: { view: PlayerView }) {
  const pendingWild = useStore((s) => s.pendingWild);
  if (!view.challenge || view.phase !== 'playing' || pendingWild) return null;
  const canStack = view.playableCardIds.length > 0;
  return (
    <Modal>
      <div className="mb-1 text-4xl">+4</div>
      <h3 className="mb-2 text-xl font-black">{nameOf(view.challenge.fromId)} played Wild Draw Four</h3>
      <p className="mb-4 text-sm text-white/65">
        Challenge if you think they had a card of the previous colour. Right: they draw 4. Wrong: you draw {view.challenge.amount + 2}.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => actions.challenge(false)} className="rounded-xl bg-red-600 py-3 font-black active:scale-95">
          Challenge
        </button>
        <button onClick={() => actions.challenge(true)} className="rounded-xl bg-white/15 py-3 font-bold active:scale-95">
          Accept (+{view.challenge.amount})
        </button>
      </div>
      {canStack && (
        <button
          onClick={() => useStore.setState({ pendingWild: view.playableCardIds[0] })}
          className="mt-3 w-full rounded-xl bg-amber-400 py-2.5 font-black text-black active:scale-95"
        >
          Stack your own +4
        </button>
      )}
    </Modal>
  );
}
