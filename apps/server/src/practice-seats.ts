import {
  cookieValue,
  parseSeats,
  seatCookie,
  seatsFromRequest,
  type SeatClaim,
} from '@two-down/pair/server';

/**
 * Seats on practice games live in a cookie of their own, so they never take
 * a daily team's place or show among the phone's teams.
 */
export const PRACTICE_SEAT_COOKIE = 'pseat';

/** The most practice games a phone keeps a seat in; starting or joining one more drops the oldest. */
export const MAX_PRACTICE_SEATS = 3;

/** Every practice game seat this phone holds, oldest first. */
export function practiceSeatsFromRequest(request: Request): SeatClaim[] {
  return parseSeats(cookieValue(request, PRACTICE_SEAT_COOKIE)).slice(-MAX_PRACTICE_SEATS);
}

/**
 * The seat a request acts for: the team named in `?team=` (a daily team or a
 * practice game), or the phone's first daily team when it names none. Null
 * if the phone holds no seat on it.
 */
export function seatFromRequest(request: Request): SeatClaim | null {
  const seats = seatsFromRequest(request);
  const wanted = new URL(request.url).searchParams.get('team');
  if (wanted === null) return seats[0] ?? null;
  return (
    seats.find((s) => s.teamId === wanted) ??
    practiceSeatsFromRequest(request).find((s) => s.teamId === wanted) ??
    null
  );
}

/** The Set-Cookie header for a phone's practice game seats, keeping only the newest few. */
export function practiceSeatCookie(seats: readonly SeatClaim[], url: URL): string {
  const kept = seats.slice(-MAX_PRACTICE_SEATS);
  return seatCookie(kept, url, PRACTICE_SEAT_COOKIE);
}
