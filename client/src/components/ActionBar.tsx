// ============================================================================
// ActionBar — status strip + the floating ACTION PAD.
//
// The pad is the only place you act from. It floats over the table and can be
// dragged anywhere by its grip (position is remembered per device and per
// orientation), resized for big thumbs, and reset to the corner.
//
//   your turn     FOLD · CHECK/CALL · RAISE  (RAISE opens a tray with presets
//                 + slider; tap again to confirm)
//   not your turn pre-actions: CHECK/FOLD · CHECK · CALL ANY — queued locally
//                 and sent the moment your turn opens. The server still
//                 validates every action like any other.
//
// The client never auto-acts on timeout; the server owns the clock.
// ============================================================================
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PromptInfo } from '../hooks/useGhoulPoker';
import { ActionType } from '../engine/table';
import { avatarSrc } from '../data/ghouls';
import TurnRing, { type TurnClock } from './TurnRing';
import TweenNumber from './TweenNumber';

interface Props {
  isIdle: boolean;
  prompt: PromptInfo | null;
  status: string;
  youStack: number;
  pot: number;
  onDeal: () => void;
  onAct: (a: ActionType, amt?: number) => void;
  allInActive?: boolean;
  hideDeal?: boolean;
  /** server-synced clock, only when it's YOUR turn */
  clock?: TurnClock | null;
  /** action tapped, awaiting the server */
  pending?: ActionType | null;
  /** you hold live cards in the current hand (not folded, not all-in) */
  inHand?: boolean;
  /** what calling would cost you right now (used for pre-action labels) */
  owe?: number;
  handNo?: number;
}

type Pre = 'checkfold' | 'check' | 'callany' | null;

// ---------------------------------------------------------------------------
// draggable position, stored as fractions of the free space so it survives
// window resizes and always stays on screen
// ---------------------------------------------------------------------------
const SIZES = [1, 1.18, 1.36];
const MARGIN = 8;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const posKey = () => `ghoul_pad_${innerWidth > innerHeight ? 'l' : 'p'}`;
function loadPos(): { x: number; y: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(posKey()) || 'null');
    if (v && typeof v.x === 'number' && typeof v.y === 'number') return { x: clamp01(v.x), y: clamp01(v.y) };
  } catch { /* storage blocked */ }
  return null;
}

function usePadPosition(ref: React.RefObject<HTMLDivElement>) {
  const pos = useRef(loadPos() ?? { x: 1, y: 1 });
  const [moved, setMoved] = useState(() => !!loadPos());
  const [dragging, setDragging] = useState(false);

  const apply = useCallback(() => {
    const el = ref.current; if (!el) return;
    const freeW = Math.max(0, innerWidth - el.offsetWidth - MARGIN * 2);
    const freeH = Math.max(0, innerHeight - el.offsetHeight - MARGIN * 2);
    el.style.left = `${MARGIN + freeW * pos.current.x}px`;
    el.style.top = `${MARGIN + freeH * pos.current.y}px`;
  }, [ref]);

  useLayoutEffect(() => {
    apply();
    const el = ref.current; if (!el) return;
    // pad grows (raise tray, bigger size) → stay anchored to the same spot
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    const onResize = () => { const p = loadPos(); pos.current = p ?? { x: 1, y: 1 }; setMoved(!!p); apply(); };
    addEventListener('resize', onResize);
    return () => { ro.disconnect(); removeEventListener('resize', onResize); };
  }, [apply, ref]);

  const onPointerDown = (e: React.PointerEvent) => {
    const el = ref.current; if (!el) return;
    if ((e.target as HTMLElement).closest('button')) return; // grip buttons aren't handles
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    const left0 = el.offsetLeft, top0 = el.offsetTop;
    const w = el.offsetWidth, h = el.offsetHeight;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      const freeW = Math.max(1, innerWidth - w - MARGIN * 2);
      const freeH = Math.max(1, innerHeight - h - MARGIN * 2);
      const left = Math.max(MARGIN, Math.min(MARGIN + freeW, left0 + ev.clientX - startX));
      const top = Math.max(MARGIN, Math.min(MARGIN + freeH, top0 + ev.clientY - startY));
      el.style.left = `${left}px`; el.style.top = `${top}px`;
      pos.current = { x: (left - MARGIN) / freeW, y: (top - MARGIN) / freeH };
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      setDragging(false);
      try { localStorage.setItem(posKey(), JSON.stringify(pos.current)); } catch { /* ignore */ }
      setMoved(true);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };

  const reset = () => {
    pos.current = { x: 1, y: 1 };
    try { localStorage.removeItem(posKey()); } catch { /* ignore */ }
    setMoved(false);
    apply();
  };

  return { onPointerDown, reset, moved, dragging };
}

function loadSize(): number {
  try { const n = Number(localStorage.getItem('ghoul_pad_size')); return SIZES.includes(n) ? n : 1; } catch { return 1; }
}

export default function ActionBar({
  isIdle, prompt, status, youStack, pot, onDeal, onAct, allInActive, hideDeal, clock, pending,
  inHand = false, owe = 0, handNo = 0,
}: Props) {
  const padRef = useRef<HTMLDivElement>(null);
  const { onPointerDown, reset, moved, dragging } = usePadPosition(padRef);
  const [size, setSize] = useState(loadSize);
  const [raise, setRaise] = useState(0);
  const [trayOpen, setTrayOpen] = useState(false);
  const [pre, setPre] = useState<Pre>(null);

  // buttons are live only on your turn AND when nothing is in flight
  const active = !!prompt && !pending;
  const need = prompt?.need ?? 0;
  const turnKey = clock?.key ?? null;
  const canRaise = !!prompt && youStack > need && prompt.maxRaise > 0;
  const minR = prompt?.minRaise ?? 0;
  const maxR = prompt?.maxRaise ?? youStack;

  // new turn: reset the raise amount + close the tray. Keyed by the turn, not
  // by every snapshot, so a chat message can't yank the slider.
  useEffect(() => {
    if (prompt) setRaise(prompt.minRaise);
    setTrayOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  // pre-actions never carry across hands, and die when you're out of the hand
  useEffect(() => { setPre(null); }, [handNo]);
  useEffect(() => { if (!inHand && !prompt) setPre(null); }, [inHand, prompt]);

  // fire a queued pre-action the moment your turn opens
  useEffect(() => {
    if (!prompt || pending || !pre) return;
    const p = pre;
    const t = setTimeout(() => {
      setPre(null);
      if (p === 'checkfold') onAct(prompt.need > 0 ? 'fold' : 'call');
      else if (p === 'check') { if (prompt.need === 0) onAct('call'); } // someone bet: you decide
      else if (p === 'callany') onAct('call');
    }, 140);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  const press = (a: ActionType, amt?: number) => { if (active) { setTrayOpen(false); onAct(a, amt); } };
  const raisePress = () => {
    if (!active || !canRaise) return;
    if (!trayOpen) { setTrayOpen(true); return; }
    press('raise', raise);
  };

  const preset = (q: number | 'min' | 'max') => {
    if (!prompt) return;
    if (q === 'min') return setRaise(minR);
    if (q === 'max') return setRaise(maxR);
    // raise TO = what you've put in + the call + q × (pot after you call)
    const target = youBet + need + Math.round((pot + need) * q);
    setRaise(Math.max(minR, Math.min(maxR, target)));
  };
  const step = Math.max(10, Math.round(minR / 20) * 10);

  // hotkeys: F fold · C check/call · R raise (open tray / confirm) · Enter confirm · Esc close
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLInputElement;
      if (t?.tagName === 'INPUT' && t.type !== 'range') return;
      if (isIdle && !hideDeal && (e.key === 'd' || e.key === ' ')) onDeal();
      if (e.key === 'Escape') setTrayOpen(false);
      if (!active) return;
      if (e.key === 'f') press('fold');
      if (e.key === 'c') press('call');
      if (e.key === 'r') raisePress();
      if (e.key === 'Enter' && trayOpen) press('raise', raise);
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isIdle, raise, trayOpen, onAct, onDeal]);

  const cycleSize = () => {
    const n = SIZES[(SIZES.indexOf(size) + 1) % SIZES.length];
    setSize(n);
    try { localStorage.setItem('ghoul_pad_size', String(n)); } catch { /* ignore */ }
  };

  const callAllIn = !!prompt && need >= youStack;
  // preflop the blinds count as a bet: only an untouched street says BET
  const youBet = prompt ? Math.max(0, prompt.maxRaise - youStack) : 0;
  const facingBet = need > 0 || youBet > 0;
  const isAllInRaise = raise >= maxR;
  const mode: 'turn' | 'pre' | 'wait' = prompt ? 'turn' : inHand ? 'pre' : 'wait';
  const title = mode === 'turn' ? 'YOUR MOVE' : mode === 'pre' ? 'PLAN AHEAD' : 'WAITING';
  const togglePre = (p: Exclude<Pre, null>) => setPre((cur) => (cur === p ? null : p));

  return (
    <div className={`actionbar${prompt ? ' yourturn' : ''}${pending ? ' is-pending' : ''}`}>
      <div className="statusline">{status}</div>
      <div className="youtag">
        <span className="av"><img src={avatarSrc('YOU')} className="ghoul-img" alt="you" /></span>
        <span className="nm">YOU</span>
        <TweenNumber className="st" value={youStack} prefix="◈ " />
      </div>
      {!hideDeal && <button className="gbtn deal" disabled={!isIdle} onClick={onDeal}>DEAL</button>}

      {createPortal(<div
        ref={padRef}
        className={`apad mode-${mode}${dragging ? ' dragging' : ''}${trayOpen ? ' tray' : ''}${pending ? ' is-pending' : ''}`}
        style={{ ['--ps' as string]: size }}
      >
        <div className="apad-grip" onPointerDown={onPointerDown} title="Drag to move">
          <span className="apad-dots" aria-hidden="true">⋮⋮</span>
          <span className="apad-title">{title}</span>
          {mode === 'turn' && <TurnRing clock={clock ?? null} size={30} className="apad-ring" />}
          <span className="apad-tools">
            <button className="apad-tool" onClick={cycleSize} title="Button size" aria-label="Change button size">
              {size === 1 ? 'A' : size < 1.3 ? 'A+' : 'A++'}
            </button>
            {moved && <button className="apad-tool" onClick={reset} title="Put it back in the corner" aria-label="Reset position">↺</button>}
          </span>
        </div>

        {mode === 'turn' && trayOpen && canRaise && (
          <div className="apad-tray">
            <div className="apad-presets">
              <button onClick={() => preset('min')} className={raise === minR ? 'on' : ''}>MIN</button>
              <button onClick={() => preset(0.5)}>½ POT</button>
              <button onClick={() => preset(0.75)}>¾</button>
              <button onClick={() => preset(1)}>POT</button>
              <button onClick={() => preset('max')} className={`allin${isAllInRaise ? ' on' : ''}`}>ALL IN</button>
            </div>
            <div className="apad-slider">
              <button className="step" onClick={() => setRaise((r) => Math.max(minR, r - step))} aria-label="less">−</button>
              <input type="range" min={minR} max={maxR} step={1} value={raise} onChange={(e) => setRaise(+e.target.value)} aria-label="Raise amount" />
              <button className="step" onClick={() => setRaise((r) => Math.min(maxR, r + step))} aria-label="more">+</button>
            </div>
          </div>
        )}

        <div className="apad-main">
          {mode === 'turn' && (
            <>
              <button className={`abtn fold${pending === 'fold' ? ' sent' : ''}`} disabled={!active} onClick={() => press('fold')}>
                FOLD<small className="hk">F</small>
              </button>
              <button className={`abtn call${pending === 'call' ? ' sent' : ''}${callAllIn ? ' allin' : ''}`} disabled={!active} onClick={() => press('call')}>
                {callAllIn ? 'ALL IN' : need > 0 ? 'CALL' : 'CHECK'}
                <small>{need > 0 ? `◈${Math.min(need, youStack).toLocaleString()}` : <span className="hk">C</span>}</small>
              </button>
              {canRaise && (
                <button
                  className={`abtn raise${trayOpen ? ' confirm' : ''}${isAllInRaise && trayOpen ? ' allin' : ''}${pending === 'raise' ? ' sent' : ''}${allInActive ? ' danger' : ''}`}
                  disabled={!active}
                  onClick={raisePress}
                >
                  {trayOpen ? (isAllInRaise ? 'ALL IN' : facingBet ? 'RAISE TO' : 'BET') : facingBet ? 'RAISE' : 'BET'}
                  <small>{trayOpen ? `◈${raise.toLocaleString()} ✓` : '▲'}</small>
                </button>
              )}
            </>
          )}
          {mode === 'pre' && (
            <>
              <button className={`abtn pre${pre === 'checkfold' ? ' on' : ''}`} onClick={() => togglePre('checkfold')}>
                {owe > 0 ? 'FOLD' : 'CHECK/FOLD'}<small>{pre === 'checkfold' ? '✓ QUEUED' : 'auto'}</small>
              </button>
              {owe === 0 && (
                <button className={`abtn pre${pre === 'check' ? ' on' : ''}`} onClick={() => togglePre('check')}>
                  CHECK<small>{pre === 'check' ? '✓ QUEUED' : 'if free'}</small>
                </button>
              )}
              <button className={`abtn pre${pre === 'callany' ? ' on' : ''}`} onClick={() => togglePre('callany')}>
                CALL ANY<small>{pre === 'callany' ? '✓ QUEUED' : owe > 0 ? `◈${Math.min(owe, youStack).toLocaleString()}+` : 'any bet'}</small>
              </button>
            </>
          )}
          {mode === 'wait' && <div className="apad-wait">{status || 'Waiting for the next hand…'}</div>}
        </div>
      </div>, document.body)}
    </div>
  );
}
