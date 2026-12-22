/** The two seats in a pair. */
export type Seat = 1 | 2;

export function partnerOf(seat: Seat): Seat {
  return seat === 1 ? 2 : 1;
}
