import { useEffect, useRef, useState } from 'react';
import { CHAT_MAX } from '@uno/shared';
import { actions } from '../net';
import { useStore } from '../store';

/** The room's group chat: messages so far this round, plus a box to send one. */
export function ChatThread({ className = '', listClass = 'max-h-40', autoFocus }: { className?: string; listClass?: string; autoFocus?: boolean }) {
  const chat = useStore((s) => s.chat);
  const me = useStore((s) => s.session?.playerId);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat]);
  return (
    <div className={className}>
      <div ref={listRef} className={`mb-2 space-y-1 overflow-y-auto text-sm ${listClass}`}>
        {chat.length === 0 && <div className="text-white/40">No messages yet. Say hi 👋</div>}
        {chat.map((m, i) => (
          <div key={`${m.at}-${i}`} className="break-words">
            <span className={`font-name font-bold ${m.from === me ? 'text-amber-300' : 'text-sky-300'}`}>{m.from === me ? 'You' : m.name}:</span>{' '}
            <span className="select-text">{m.text}</span>
          </div>
        ))}
      </div>
      <form
        className="flex gap-1.5"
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
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message the table…"
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-lg bg-white/10 px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-amber-300/60"
        />
        <button disabled={!text.trim()} className="rounded-lg bg-amber-400 px-3.5 text-sm font-semibold text-black transition-transform active:scale-[0.97] disabled:opacity-40">
          Send
        </button>
      </form>
      <p className="mt-1.5 text-[0.7rem] text-white/35">Messages clear when the round ends.</p>
    </div>
  );
}
