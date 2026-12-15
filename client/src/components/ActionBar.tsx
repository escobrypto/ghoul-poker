import { useEffect, useState } from 'react';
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
}

export default function ActionBar({ isIdle, prompt, status, youStack, pot, onDeal, onAct, allInActive, hideDeal, clock, pending }: Props) {
  const [raise, setRaise] = useState(0);

  // buttons are live only on your turn AND when nothing is in flight
  const active = !!prompt && !pending;
  const need = prompt?.need ?? 0;
  const turnKey = clock?.key ?? null;

  // reset the raise slider once per NEW turn — not on every snapshot, so
  // a chat message or a reconnect can't yank the slider out from under you
  useEffect(() => {
    if (prompt) setRaise(prompt.minRaise);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  // NOTE: no client-side auto-act. The server owns the clock and acts on
  // timeout; the client only draws it. (Old client folded you at 15s while
  // the server allowed 20s.)

  // hotkeys
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (isIdle && (e.key === 'd' || e.key === ' ')) onDeal();
      if (!active) return;
      if (e.key === 'f') press('fold');
      if (e.key === 'c') press('call');
      if (e.key === 'r') press('raise', raise);
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isIdle, raise, onAct, onDeal]);

  const quick = (q: number) => {
    if (!prompt) return;
    // raise TO = what it costs to call now + q × (pot after you call)
    const youBet = prompt.maxRaise - youStack;
    const toCall = youBet + need;
    const target = toCall + Math.round((pot + need) * q);
    setRaise(Math.max(prompt.minRaise, Math.min(prompt.maxRaise, target)));
  };

  const press = (a: ActionType, amt?: number) => { if (active) onAct(a, amt); };

  return (
    <div className={`actionbar${prompt ? ' yourturn' : ''}${pending ? ' is-pending' : ''}`}>
      <div className="statusline">{status}{prompt && prompt.strength > 0 && <span className="read"> · Read: {(prompt.strength * 100) | 0}% to win</span>}</div>
      <div className="youtag">
        <span className="av"><img src={avatarSrc('YOU')} className="ghoul-img" alt="you" /></span>
        <span className="nm">YOU</span>
        <TweenNumber className="st" value={youStack} prefix="◈ " />
      </div>
      <div className="btnrow">
        {!hideDeal && <button className="gbtn deal" disabled={!isIdle} onClick={onDeal}>DEAL</button>}
        <button className={`gbtn fold${pending === 'fold' ? ' sent' : ''}`} disabled={!active} onClick={() => press('fold')}>FOLD <small className="hk">F</small></button>
        <button className={`gbtn call${pending === 'call' ? ' sent' : ''}`} disabled={!active} onClick={() => press('call')}>
          {need > 0 ? `CALL ◈${Math.min(need, youStack)}` : 'CHECK'} <small className="hk">C</small>
        </button>
        <button className={`gbtn raise${pending === 'raise' ? ' sent' : ''}`} disabled={!active || youStack <= need} onClick={() => press('raise', raise)}>
          RAISE TO <small>◈{raise.toLocaleString()}</small>
        </button>
        <button className={`gbtn allin${allInActive ? ' danger' : ''}`} disabled={!active} onClick={() => press('raise', prompt?.maxRaise ?? youStack)}>
          ALL IN <small>◈{youStack.toLocaleString()}</small>
        </button>
        <div className="quickbets">
          <button onClick={() => quick(0.5)} disabled={!active}>½</button>
          <button onClick={() => quick(0.75)} disabled={!active}>¾</button>
          <button onClick={() => quick(1)} disabled={!active}>POT</button>
        </div>
        <div className="sliderwrap">
          <button className="step" disabled={!active} onClick={() => setRaise((r) => Math.max(prompt?.minRaise ?? 0, r - 20))}>−</button>
          <input
            type="range" min={prompt?.minRaise ?? 0} max={prompt?.maxRaise ?? 100}
            value={raise} disabled={!active || youStack <= need}
            onChange={(e) => setRaise(+e.target.value)}
          />
          <button className="step" disabled={!active} onClick={() => setRaise((r) => Math.min(prompt?.maxRaise ?? r, r + 20))}>+</button>
          <span className="raiseval">◈ {raise.toLocaleString()}</span>
        </div>
        <div className="timerwrap">
          <TurnRing clock={prompt ? clock ?? null : null} />
          <span className="tb-label">{prompt ? 'YOUR CLOCK' : 'WAITING'}</span>
        </div>
      </div>
    </div>
  );
}
