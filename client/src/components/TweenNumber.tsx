// ============================================================================
// TweenNumber — counts smoothly from the old value to the new one instead of
// snapping. Pot, stacks and bankroll all use it, which is most of the
// "mobile game" feel: numbers roll, they never jump.
//
// Cheap by design: one rAF loop only while a tween is running, writes straight
// to the DOM node (no React re-render per frame), respects reduced motion.
// ============================================================================
import { useEffect, useRef } from 'react';

const reduceMotion =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

interface Props {
  value: number;
  /** ms for a full tween; small changes finish faster */
  duration?: number;
  className?: string;
  prefix?: string;
}

export default function TweenNumber({ value, duration = 650, className, prefix = '' }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const raf = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    const to = value;
    cancelAnimationFrame(raf.current);

    if (from === to || reduceMotion) {
      shown.current = to;
      el.textContent = prefix + to.toLocaleString();
      return;
    }

    // scale duration with the size of the change so a +10 blind doesn't crawl
    const delta = Math.abs(to - from);
    const ms = Math.min(duration, 220 + Math.log10(delta + 1) * 140);
    const t0 = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const v = Math.round(from + (to - from) * easeOutCubic(t));
      shown.current = v;
      el.textContent = prefix + v.toLocaleString();
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration, prefix]);

  return <span ref={ref} className={className}>{prefix + shown.current.toLocaleString()}</span>;
}
