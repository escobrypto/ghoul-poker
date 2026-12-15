import { useEffect, useRef, useState } from 'react';
import { Suit } from '../engine/poker';

interface Props {
  card?: string;
  big?: boolean;
  mine?: boolean;        // local player's hole cards — the hero of the table
  faceUp?: boolean;      // should this card reveal its face?
  win?: boolean;
  dimmed?: boolean;      // folded player's cards tilt + dim
  dealIndex?: number;    // stagger order for the slide-in
  onFlip?: () => void;   // fired exactly when the card flips to reveal
}

// ---------------------------------------------------------------------------
// CARD v4 — a real deck. Ivory faces, red/black suits, traditional pip
// layouts for 2-10, one big pip on aces, and the Ghoul Gang portraits as the
// court cards (K = Ghoul King, Q = Degen Oracle, J = River Rat). Everything
// is drawn as one SVG on a 58x82 grid so it stays crisp at any table scale.
// ---------------------------------------------------------------------------
const SUIT_PATH: Record<string, string> = {
  h: 'M50 92 C24 68 4 50 4 30 C4 15 15 5 29 5 C38 5 46 10 50 19 C54 10 62 5 71 5 C85 5 96 15 96 30 C96 50 76 68 50 92 Z',
  d: 'M50 2 L86 50 L50 98 L14 50 Z',
  s: 'M50 3 C64 24 94 39 94 61 C94 75 84 84 71 84 C63 84 57 80 54 74 C55 83 59 91 66 97 L34 97 C41 91 45 83 46 74 C43 80 37 84 29 84 C16 84 6 75 6 61 C6 39 36 24 50 3 Z',
  c: 'M50 4 a18 18 0 1 0 0.1 0 Z M25 38 a18 18 0 1 0 0.1 0 Z M75 38 a18 18 0 1 0 0.1 0 Z M44 52 L56 52 C56 72 60 86 68 97 L32 97 C40 86 44 72 44 52 Z',
};

const RED = new Set(['h', 'd']);

const COURT: Record<string, string> = {
  K: '/assets/avatars/ghoul-king.png',
  Q: '/assets/avatars/degen-oracle.png',
  J: '/assets/avatars/river-rat.png',
};

// classic pip positions on a 3x(0..1) field: [column 0|1|2, row 0..1]
const PIPS: Record<string, [number, number][]> = {
  '2': [[1, 0], [1, 1]],
  '3': [[1, 0], [1, 0.5], [1, 1]],
  '4': [[0, 0], [2, 0], [0, 1], [2, 1]],
  '5': [[0, 0], [2, 0], [1, 0.5], [0, 1], [2, 1]],
  '6': [[0, 0], [2, 0], [0, 0.5], [2, 0.5], [0, 1], [2, 1]],
  '7': [[0, 0], [2, 0], [1, 0.25], [0, 0.5], [2, 0.5], [0, 1], [2, 1]],
  '8': [[0, 0], [2, 0], [1, 0.25], [0, 0.5], [2, 0.5], [1, 0.75], [0, 1], [2, 1]],
  '9': [[0, 0], [2, 0], [0, 1 / 3], [2, 1 / 3], [1, 0.5], [0, 2 / 3], [2, 2 / 3], [0, 1], [2, 1]],
  'T': [[0, 0], [2, 0], [1, 1 / 6], [0, 1 / 3], [2, 1 / 3], [0, 2 / 3], [2, 2 / 3], [1, 5 / 6], [0, 1], [2, 1]],
};

// card grid is 58 x 82
const W = 58, H = 82;
const PIP_X = [21.2, 29, 36.8];
const PIP_Y0 = 12.5, PIP_Y1 = 69.5;

function Pip({ d, x, y, size, flip }: { d: string; x: number; y: number; size: number; flip?: boolean }) {
  const k = size / 100;
  const t = `translate(${x} ${y}) ${flip ? 'rotate(180) ' : ''}translate(${-size / 2} ${-size / 2}) scale(${k})`;
  return <path d={d} transform={t} />;
}

function Index({ rank, d, flip }: { rank: string; d: string; flip?: boolean }) {
  return (
    <g transform={flip ? `rotate(180 ${W / 2} ${H / 2})` : undefined}>
      <text x={7.4} y={15.6} className={`cx-rank${rank.length > 1 ? ' two' : ''}`} textAnchor="middle">{rank}</text>
      <Pip d={d} x={7.4} y={22.4} size={7.6} />
    </g>
  );
}

function CardFace({ r, s, rank }: { r: string; s: string; rank: string }) {
  const d = SUIT_PATH[s];
  const pips = PIPS[r];
  const court = COURT[r];
  const clip = `cc-${r}${s}`;
  return (
    <svg className="cx" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label={`${rank}${s}`}>
      <Index rank={rank} d={d} />
      <Index rank={rank} d={d} flip />
      {pips && pips.map(([c, row], i) => {
        const y = PIP_Y0 + (PIP_Y1 - PIP_Y0) * row;
        const size = pips.length >= 9 ? 9.4 : 10.8;
        return <Pip key={i} d={d} x={PIP_X[c]} y={y} size={size} flip={row > 0.5} />;
      })}
      {r === 'A' && (
        <>
          <Pip d={d} x={W / 2} y={H / 2} size={s === 's' ? 30 : 26} />
          {s === 's' && <circle cx={W / 2} cy={H / 2 - 1} r={2.3} className="cx-ace-dot" />}
        </>
      )}
      {court && (
        <g>
          <defs><clipPath id={clip}><rect x={13.5} y={10} width={31} height={62} rx={2} /></clipPath></defs>
          <rect x={13.5} y={10} width={31} height={62} rx={2} className="cx-courtbg" />
          <image href={court} x={6} y={10} width={46} height={62} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
          <rect x={13.5} y={10} width={31} height={62} rx={2} className="cx-courtframe" />
          <rect x={14.9} y={11.4} width={28.2} height={59.2} rx={1.3} className="cx-courtgild" />
          <Pip d={d} x={39.3} y={15.8} size={6.2} />
          <Pip d={d} x={18.7} y={66.2} size={6.2} flip />
        </g>
      )}
    </svg>
  );
}

export default function CryptoCard({
  card, big, mine, faceUp = true, win, dimmed, dealIndex = 0, onFlip,
}: Props) {
  const [flipped, setFlipped] = useState(false);
  const flipFired = useRef(false);

  useEffect(() => {
    if (!card || !faceUp) { setFlipped(false); flipFired.current = false; return; }
    if (dealIndex < 0) { setFlipped(true); flipFired.current = true; return; }
    const slide = 90 * dealIndex;
    const t = setTimeout(() => {
      setFlipped(true);
      if (!flipFired.current) { flipFired.current = true; onFlip?.(); }
    }, slide + 240);
    return () => clearTimeout(t);
  }, [card, faceUp, dealIndex, onFlip]);

  if (!card) return <div className={`cardwrap${big ? ' big' : ''}${mine ? ' mine' : ''}`} />;

  const r = card[0];
  const s = card[1] as Suit;
  const rank = r === 'T' ? '10' : r;
  const known = !!SUIT_PATH[s as string] && card.length >= 2;
  const showFront = faceUp && flipped && known;

  return (
    <div
      className={`cardwrap${big ? ' big' : ''}${mine ? ' mine' : ''}${dimmed ? ' dimmed' : ''}`}
      style={{ ['--di' as string]: dealIndex }}
    >
      <div className={`card3d${showFront ? ' flipped' : ''}`}>
        {/* back face — skull art from the card sheet */}
        <div className="cardface back" />
        {known && (
          <div
            className={`cardface front ${RED.has(s as string) ? 'red' : 'black'}${win ? ' win' : ''}`}
          >
            <CardFace r={r} s={s as string} rank={rank} />
          </div>
        )}
      </div>
    </div>
  );
}
