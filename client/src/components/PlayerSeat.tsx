import { Player } from '../engine/table';
import { avatarSrc, flameFor, seatLayout } from '../data/ghouls';
import CryptoCard from './CryptoCard';
import TweenNumber from './TweenNumber';
import TurnRing, { type TurnClock } from './TurnRing';
import { avatarUrl as proxyAvatar } from '../discord/discord';

interface Props {
  player: Player;
  index: number;
  total: number;
  isButton: boolean;
  isActive: boolean;
  isWinner: boolean;
  showdown: boolean;
  winningCards: string[];
  bubble?: string;
  action?: { label: string; kind: string };
  maxStack: number;
}

interface Props {
  player: Player;
  index: number;
  total: number;
  isButton: boolean;
  isActive: boolean;
  isWinner: boolean;
  showdown: boolean;
  winningCards: string[];
  bubble?: string;
  action?: { label: string; kind: string };
  maxStack: number;
  winBurstXp?: number;
  seatDealOffset: number;   // stagger so cards deal one-at-a-time around the table
  onCardFlip?: () => void;
  allIn?: boolean;          // this player is the all-in cinematic subject
  clock?: TurnClock | null; // server action clock, only on the acting seat
  avatarUrl?: string | null; // real profile picture (Discord); falls back to the ghoul roster
}

export default function PlayerSeat({
  player, index, total, isButton, isActive, isWinner, showdown, winningCards, bubble, action, maxStack, winBurstXp,
  seatDealOffset, onCardFlip, allIn, clock, avatarUrl,
}: Props) {
  const pos = seatLayout(total)[index];
  const realAvatar = proxyAvatar(avatarUrl);
  const flame = flameFor(player.name);
  const reveal = player.you || showdown;
  const stackPct = Math.min(100, (player.stack / maxStack) * 100);

  return (
    <div
      className={`seat${player.you ? ' you' : ''}${player.folded ? ' folded' : ''}${isActive ? ' active' : ''}${isWinner ? ' winner' : ''}${isButton ? ' has-button' : ''}${allIn ? ' allin' : ''}`}
      style={{ left: `${pos.x}%`, top: `${pos.y}%`, ['--flame' as string]: flame, ['--depth' as string]: (0.86 + (pos.y / 100) * 0.22).toFixed(3) }}
    >
      {winBurstXp != null && <div className="winburst">+{winBurstXp} XP</div>}
      <div className="pod">
        {bubble && <div className="bubble show">{bubble}</div>}
        {action && <div className={`paction show ${action.kind}`}>{action.label}</div>}
        <div className="seat-aura" />
        <div className="spritebox">
          {realAvatar
            ? <img src={realAvatar} alt="" className="ghoul-img real-avatar" draggable={false}
                onError={(e) => { const t = e.currentTarget; t.onerror = null; t.classList.remove('real-avatar'); t.src = avatarSrc(player.name); }} />
            : <img src={avatarSrc(player.name)} alt="" className="ghoul-img" draggable={false} />}
          {isActive && clock && <TurnRing clock={clock} size={54} showNumber={false} className="seat-ring" />}
        </div>
        <div className="pname">{player.name}</div>
        <TweenNumber className="pchips" value={player.stack} />
        <div className="pbar"><i style={{ width: `${stackPct}%` }} /></div>
        <div className="holecards">
          {player.cards.map((c, i) => (
            <CryptoCard
              key={i}
              card={c}
              mine={player.you}
              faceUp={reveal}
              win={winningCards.includes(c)}
              dimmed={player.folded}
              dealIndex={seatDealOffset + i}
              onFlip={onCardFlip}
            />
          ))}
        </div>
        <div className="dealerbtn">D</div>
      </div>
    </div>
  );
}
