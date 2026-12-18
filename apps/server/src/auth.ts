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

/** The seat cookie from a request, if it's there and well formed. */
export function seatFromRequest(request: Request): SeatClaim | null {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === SEAT_COOKIE) return parseSeat(part.slice(eq + 1).trim());
  }
  return null;
}

/**
 * The Set-Cookie header that gives a phone its seat: httpOnly so no script
 * can read it, SameSite=Lax so other sites can't send it, Secure over https.
 */
export function seatCookie(claim: SeatClaim | null, url: URL): string {
  const parts = [
    `${SEAT_COOKIE}=${claim ? formatSeat(claim) : ''}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${claim ? COOKIE_MAX_AGE : 0}`,
  ];
  if (url.protocol === 'https:') parts.push('Secure');
  return parts.join('; ');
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
 * A player's name, tidied: trimmed, inner spaces collapsed, control
 * characters dropped, at most 20 characters. Null if nothing is left.
 */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = Array.from(raw.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim())
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .trim();
  return name || null;
}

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
