/**
 * Seats, invites and the cookie that remembers a phone's seat. No accounts:
 * a team is two seats, and a phone proves it holds one with a random token
 * that only ever lives in an httpOnly cookie. The server keeps only its hash.
 *
 * Pure functions over Web Crypto, so they run the same in the Worker and in tests.
 */

import type { Seat } from '@two-down/game';

/** The cookie's name. Not `__Host-`, because local dev serves plain http. */
export const SEAT_COOKIE = 'seat';

/** As long as browsers let a cookie live (Chrome caps it at 400 days). */
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/** How long a join link works, unless it's used first. */
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

/** The longest name a player can pick. */
export const MAX_NAME_LENGTH = 20;

const TEAM_ID = /^[A-Za-z0-9_-]{16}$/;
const SECRET = /^[A-Za-z0-9_-]{16,64}$/;

/** `bytes` random bytes, base64url without padding. */
export function randomToken(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** A new team's id: 96 random bits, 16 characters. */
export const newTeamId = () => randomToken(12);

/** A new seat token: 256 random bits. */
export const newSeatToken = () => randomToken(32);

/** A new invite secret: 96 random bits, short enough for a tidy link. */
export const newInviteSecret = () => randomToken(12);

/** SHA-256 of `text`, hex. Seat tokens are stored only as this. */
export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings in time that doesn't depend on where they differ. */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface SeatClaim {
  teamId: string;
  seat: Seat;
  token: string;
}

/** The cookie's value: `teamId.seat.token`. */
export function formatSeat({ teamId, seat, token }: SeatClaim): string {
  return `${teamId}.${seat}.${token}`;
}

export function parseSeat(value: string | undefined): SeatClaim | null {
  const parts = value?.split('.');
  if (parts?.length !== 3) return null;
  const [teamId = '', seat, token = ''] = parts;
  if (!TEAM_ID.test(teamId) || !SECRET.test(token)) return null;
  if (seat !== '1' && seat !== '2') return null;
  return { teamId, seat: seat === '1' ? 1 : 2, token };
}

/**
 * The most teams one phone can be on: a saved partner and a few others. Each
 * seat is about 62 characters of cookie, far under the 4 KB a browser keeps.
 */
export const MAX_SEATS = 6;

/** Seats in the cookie are joined with `~`, which none of their parts can hold. */
const SEAT_SEPARATOR = '~';

/**
 * Every seat in a cookie value, first one first: the phone's saved partner,
 * then the teams it joined or started after. Malformed entries are dropped,
 * and so is a second seat on the same team.
 */
export function parseSeats(value: string | undefined): SeatClaim[] {
  const seats: SeatClaim[] = [];
  for (const part of value?.split(SEAT_SEPARATOR) ?? []) {
    const claim = parseSeat(part);
    if (claim && !seats.some((s) => s.teamId === claim.teamId)) seats.push(claim);
  }
  return seats.slice(0, MAX_SEATS);
}

/** A cookie's raw value from a request, or undefined if it wasn't sent. */
export function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/** Every seat this phone holds on a daily team, from the request's cookie. */
export function seatsFromRequest(request: Request): SeatClaim[] {
  return parseSeats(cookieValue(request, SEAT_COOKIE));
}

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

/** The seats with `claim` in place of any seat on its team, or added at the end. */
export function withSeat(seats: readonly SeatClaim[], claim: SeatClaim): SeatClaim[] {
  const at = seats.findIndex((s) => s.teamId === claim.teamId);
  if (at < 0) return [...seats, claim];
  return seats.map((s, i) => (i === at ? claim : s));
}

/** The seats without the one on `teamId`. */
export function withoutSeat(seats: readonly SeatClaim[], teamId: string): SeatClaim[] {
  return seats.filter((s) => s.teamId !== teamId);
}

/**
 * A long-lived Set-Cookie header: httpOnly so no script can read it,
 * SameSite=Lax so other sites can't send it, Secure over https. An empty
 * value clears it.
 */
export function privateCookie(name: string, value: string, url: URL): string {
  const parts = [
    `${name}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${value ? COOKIE_MAX_AGE : 0}`,
  ];
  if (url.protocol === 'https:') parts.push('Secure');
  return parts.join('; ');
}

/** The Set-Cookie header that gives a phone its daily team seats. No seats clears it. */
export function seatCookie(seats: readonly SeatClaim[], url: URL): string {
  return privateCookie(SEAT_COOKIE, seats.map(formatSeat).join(SEAT_SEPARATOR), url);
}

/** The Set-Cookie header for a phone's practice game seats, keeping only the newest few. */
export function practiceSeatCookie(seats: readonly SeatClaim[], url: URL): string {
  const kept = seats.slice(-MAX_PRACTICE_SEATS);
  return privateCookie(PRACTICE_SEAT_COOKIE, kept.map(formatSeat).join(SEAT_SEPARATOR), url);
}

/** One part of a path, decoded. Empty, which no route accepts, if it's garbled (`%E0%A4%A`). */
export function decodePart(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return '';
  }
}

/** A join link's code: `teamId.secret`. */
export interface InviteCode {
  teamId: string;
  secret: string;
}

export function formatInvite({ teamId, secret }: InviteCode): string {
  return `${teamId}.${secret}`;
}

export function parseInvite(code: string | undefined): InviteCode | null {
  const parts = code?.split('.');
  if (parts?.length !== 2) return null;
  const [teamId = '', secret = ''] = parts;
  if (!TEAM_ID.test(teamId) || !SECRET.test(secret)) return null;
  return { teamId, secret };
}

/**
 * A player's name, tidied: trimmed, inner spaces collapsed, control and
 * invisible characters dropped, at most 20 characters. The two joiners stay,
 * since some emoji and scripts are spelled with them. Null if nothing is left.
 */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const visible = raw.replace(/(?![\u200c\u200d])\p{C}/gu, '').replace(/\s+/g, ' ');
  const name = Array.from(visible.replace(JOINED_ENDS, ''))
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .replace(JOINED_ENDS, '');
  return name || null;
}

/** Spaces, and joiners with nothing to join, at either end of a name. */
const JOINED_ENDS = /^[\s\u200c\u200d]+|[\s\u200c\u200d]+$/g;

/** An IANA time zone this runtime knows, or UTC. */
export function cleanTimeZone(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 64) return 'UTC';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: raw }).resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

/** The calendar date it is now in `timeZone`, `YYYY-MM-DD`. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Whether a request that changes something came from this site. Browsers
 * send Origin on every POST and WebSocket handshake; a different one means
 * another site is trying to act with this phone's cookie.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  return origin === null || origin === new URL(request.url).origin;
}
