import { useStore } from '../store';

export default function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-40 flex flex-col items-center gap-1.5 px-3">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`animate-toast max-w-[92vw] rounded-xl px-3 py-1.5 text-center text-sm font-medium shadow-lg backdrop-blur ${
            t.tone === 'error' ? 'bg-red-600/90 text-white' : t.tone === 'good' ? 'bg-emerald-500/90 text-white' : 'bg-black/65 text-white'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
