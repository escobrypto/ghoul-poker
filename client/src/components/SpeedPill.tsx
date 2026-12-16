// ============================================================================
// SpeedPill — table speed (CPU think time + pauses between streets/hands).
// The host taps to cycle NORMAL → FAST → TURBO; everyone else just sees it.
// The server enforces host-only and only changes pacing, never the poker.
// ============================================================================
type Speed = 'normal' | 'fast' | 'turbo';
const ORDER: Speed[] = ['normal', 'fast', 'turbo'];
const LABEL: Record<Speed, string> = { normal: '▶ NORMAL', fast: '▶▶ FAST', turbo: '▶▶▶ TURBO' };

export default function SpeedPill({ speed, isHost, onChange }: {
  speed: Speed; isHost: boolean; onChange: (s: Speed) => void;
}) {
  const next = ORDER[(ORDER.indexOf(speed) + 1) % ORDER.length];
  return (
    <button
      className={`speed-pill sp-${speed}${isHost ? '' : ' locked'}`}
      onClick={() => isHost && onChange(next)}
      title={isHost ? `Table speed — tap for ${next.toUpperCase()}` : 'Table speed (the host sets this)'}
      aria-label={`Table speed ${speed}${isHost ? ', tap to change' : ''}`}
    >
      <span className="sp-k">SPEED</span>
      <span className="sp-v">{LABEL[speed]}</span>
    </button>
  );
}
