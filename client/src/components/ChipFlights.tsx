import { ChipFlight } from '../hooks/useGhoulPoker';
import { seatLayout } from '../data/ghouls';
import { POT_PILE, betSpot } from '../data/tableGeometry';
import { DENOMS } from './ChipStack';

interface Props {
  flights: ChipFlight[];
  playerCount: number;
}

// Flights use the same stage geometry as the chips resting on the felt, so a
// chip leaves a seat, slides across the table and lands exactly on its pile.
export default function ChipFlights({ flights, playerCount }: Props) {
  const layout = seatLayout(playerCount);
  const at = (i: number, bet?: boolean) => {
    if (i === -1) return POT_PILE;
    const seat = layout[i] ?? layout[0];
    return bet ? betSpot(seat) : seat;
  };

  return (
    <div className="chip-flights">
      {flights.map((f, idx) => {
        const start = at(f.from, f.fromBet);
        const end = at(f.to, f.toBet);
        const toWinner = f.from === -1 && f.to !== -1;
        // small spread so chips don't perfectly overlap
        const jx = (idx % 5 - 2) * 0.9;
        const jy = (Math.floor(idx / 5) % 3 - 1) * 0.8;
        const style = {
          ['--sx' as string]: `${start.x + jx}%`,
          ['--sy' as string]: `${start.y + jy}%`,
          ['--ex' as string]: `${end.x + jx * 0.3}%`,
          ['--ey' as string]: `${end.y + jy * 0.3}%`,
          animationDelay: `${(idx % 6) * 40}ms`,
        } as React.CSSProperties;
        const img = DENOMS[(f.color + idx) % DENOMS.length][1];
        return <img key={f.key} src={`/assets/chips/${img}.png`} alt="" className={`flychip${toWinner ? ' towin' : ''}`} style={style} />;
      })}
    </div>
  );
}
