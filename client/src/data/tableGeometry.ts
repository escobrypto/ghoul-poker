// ============================================================================
// Table geometry shared by the chips on the felt and the chip flights, all in
// % of the 1280x720 play stage (same space the seats use). Keeping it in one
// place means a flying chip lands exactly where the resting stack is drawn.
// ============================================================================

/** where collected pot chips rest: just below the POT banner */
export const POT_PILE = { x: 50, y: 41.5 };

/** where a player's current-street bet sits on the felt, in front of them */
export function betSpot(seat: { x: number; y: number }): { x: number; y: number } {
  if (seat.y > 70) return { x: seat.x - 16, y: seat.y - 7 };        // you (bottom centre): beside your plate
  if (seat.y < 26) return { x: seat.x + (seat.x <= 50 ? 12 : -12), y: seat.y + 19 }; // far side, on the felt
  const k = 0.42;                                                   // side seats: toward the middle
  return { x: seat.x + (50 - seat.x) * k, y: seat.y + (56 - seat.y) * k };
}
