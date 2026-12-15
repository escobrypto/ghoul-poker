// ============================================================================
// ChipStack — real denomination chips stacked on the felt.
// Breaks an amount into 1K/500/100/25/5 chips, stacks each denomination in its
// own column (front row + back row, like a real pile), and grounds the whole
// thing with a contact shadow so it sits ON the table instead of floating.
// ============================================================================
import { memo } from 'react';

export const DENOMS: [number, string][] = [
  [1000, 'chip-1k'], [500, 'chip-500'], [100, 'chip-100'], [25, 'chip-25'], [5, 'chip-5'],
];

const MAX_PER_COL = 9;
const MAX_COLS = 4;

export function breakdown(amount: number): { img: string; n: number }[] {
  let left = Math.max(0, Math.round(amount));
  const cols: { img: string; n: number }[] = [];
  for (const [v, img] of DENOMS) {
    const n = Math.floor(left / v);
    if (n > 0) { cols.push({ img, n: Math.min(n, MAX_PER_COL) }); left -= n * v; }
  }
  // odd amounts below 5 still deserve a chip
  if (!cols.length && amount > 0) cols.push({ img: 'chip-5', n: 1 });
  // keep the biggest denominations; tall columns read better than many thin ones
  return cols.slice(0, MAX_COLS);
}

// column slots: two in front, two raised behind (drawn first)
const SLOTS = [
  { x: -0.48, y: 0, z: 3 },
  { x: 0.48, y: 0, z: 3 },
  { x: 0, y: -0.36, z: 1 },
  { x: 0.96, y: -0.36, z: 1 },
];

interface Props {
  amount: number;
  /** chip diameter in stage px */
  size?: number;
  label?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

function ChipStack({ amount, size = 30, label = false, className = '', style }: Props) {
  if (amount <= 0) return null;
  const cols = breakdown(amount);
  const step = size * 0.15; // chip edge thickness in the art
  const slots = cols.length === 1 ? [{ x: 0, y: 0, z: 3 }] : SLOTS;
  return (
    <div className={`chipstack ${className}`} style={{ ...style, ['--cs' as string]: `${size}px` }}>
      <i className="cs-shadow" />
      {cols.map((c, ci) => {
        const sl = slots[ci];
        return (
          <div key={c.img} className="cs-col"
            style={{ left: `${sl.x * size}px`, top: `${sl.y * size}px`, zIndex: sl.z }}>
            {Array.from({ length: c.n }, (_, i) => (
              <img key={i} src={`/assets/chips/${c.img}.png`} alt="" draggable={false}
                style={{ bottom: `${i * step}px`, transform: `translateX(-50%) rotate(${((i * 37) % 7) - 3}deg)` }} />
            ))}
          </div>
        );
      })}
      {label && <span className="cs-label">{amount.toLocaleString()}</span>}
    </div>
  );
}

export default memo(ChipStack);
