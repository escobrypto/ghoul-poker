// ============================================================================
// TurnRing — the action clock, driven by the SERVER's deadline.
//
// The ring drains with a single CSS animation (GPU, perfectly smooth, zero
// per-frame JS). A negative animation-delay starts it partly drained when a
// turn is already underway (reconnect, late snapshot). The number ticks off
// the same deadline. The client never acts on timeout — the server does.
// ============================================================================
import { useEffect, useMemo, useState } from 'react';

export interface TurnClock {
  key: string;        // changes once per turn — restarts the animation
  deadline: number;   // performance.now() timestamp when the turn expires
  total: number;      // full turn length in ms
}

function useSecondsLeft(clock: TurnClock | null): number {
  const calc = () => (clock ? Math.max(0, Math.ceil((clock.deadline - performance.now()) / 1000)) : 0);
  const [s, setS] = useState(calc);
  useEffect(() => {
    setS(calc());
    if (!clock) return;
    const iv = window.setInterval(() => setS(calc()), 200);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock?.key]);
  return s;
}

const R = 26;

export default function TurnRing({ clock, size = 62, showNumber = true, className = '' }: {
  clock: TurnClock | null; size?: number; showNumber?: boolean; className?: string;
}) {
  const secs = useSecondsLeft(clock);
  // freeze the start offset once per turn: re-computing it on every re-render
  // would shift a running animation's delay and make the ring skip
  const elapsed = useMemo(
    () => (clock ? Math.max(0, clock.total - Math.max(0, clock.deadline - performance.now())) : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clock?.key],
  );
  const warn = !!clock && secs <= 5;

  return (
    <div className={`turnring${warn ? ' warn' : ''}${clock ? ' live' : ''} ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 62 62" aria-hidden="true">
        <circle className="tr-track" cx="31" cy="31" r={R} />
        {clock && (
          <circle
            key={clock.key}
            className="tr-fill"
            cx="31" cy="31" r={R}
            pathLength={100}
            style={{
              animationDuration: `${clock.total}ms`,
              ['--ring-ms' as string]: `${clock.total}ms`,
              animationDelay: `${-elapsed}ms`,
            }}
          />
        )}
      </svg>
      {showNumber && <span className="tr-num">{clock ? secs : ''}</span>}
    </div>
  );
}
