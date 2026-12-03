import { COLOR_HEX, type Card } from '@uno/shared';

const SIZES = {
  xs: 'w-[1.6rem] h-[2.3rem] text-[0.8rem] rounded-[5px]',
  sm: 'w-10 h-14 text-lg rounded-md',
  md: 'w-16 h-[5.6rem] text-3xl rounded-lg',
  lg: 'w-20 h-28 text-4xl rounded-xl',
};

export function symbolFor(value: Card['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return '★';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

/** Flat HTML version of a card face, used by the 2D mode and menus. */
export default function CardFace({
  card,
  size = 'md',
  dim,
  raised,
  back,
}: {
  card: Pick<Card, 'color' | 'value'>;
  size?: keyof typeof SIZES;
  dim?: boolean;
  raised?: boolean;
  back?: boolean;
}) {
  if (back) {
    return (
      <div className={`${SIZES[size]} flex items-center justify-center border-2 border-white bg-[#1c1640] shadow-md`}>
        <span className="text-amber-300">☾</span>
      </div>
    );
  }
  const wild = card.color === 'wild';
  const bg = COLOR_HEX[card.color];
  const sym = symbolFor(card.value);
  return (
    <div
      className={`${SIZES[size]} relative flex shrink-0 items-center justify-center overflow-hidden ${size === 'xs' ? 'border-[1.5px]' : 'border-[3px]'} border-white shadow-md transition ${
        dim ? 'brightness-50' : ''
      } ${raised ? '-translate-y-2 ring-2 ring-amber-300' : ''}`}
      style={{ background: bg }}
    >
      <div
        className="absolute inset-[12%] rounded-[50%] bg-white/95"
        style={{ transform: 'rotate(28deg)', background: wild ? 'conic-gradient(#e53935 0 25%, #f9b916 0 50%, #43a047 0 75%, #1e88e5 0)' : undefined }}
      />
      <span
        className="relative font-black"
        style={{ color: wild ? '#fff' : bg, textShadow: wild ? '0 2px 3px #000' : '0 1px 0 rgba(0,0,0,0.25)' }}
      >
        {sym}
      </span>
      {size !== 'xs' && <span className="absolute left-1 top-0.5 text-[0.45em] font-bold text-white">{sym}</span>}
    </div>
  );
}
