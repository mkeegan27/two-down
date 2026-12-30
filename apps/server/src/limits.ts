/**
 * Rate limits, so one address can't use up the day's Durable Object allowance
 * and stop everyone's games. Two of Cloudflare's rate limiting bindings (set
 * in wrangler.jsonc) do the counting:
 *
 * - `LIVE_LIMIT`: everything that reaches a Durable Object, including messages
 *   sent into a game room.
 * - `START_LIMIT`: starting a team, a practice game or a party, which stores the most, and
 *   signing up for updates, which sends an email.
 *
 * The counts are approximate and kept per Cloudflare location, which is fine
 * for stopping a flood. Wrong join codes have a stricter count (codes.ts in @two-down/pair).
 */

import { requestKey, seatsFromRequest, spend, type LiveLimitEnv } from '@two-down/pair/server';
import { hasPlayer } from './player.ts';
import { practiceSeatsFromRequest } from './practice-seats.ts';

export interface LimitEnv extends LiveLimitEnv {
  START_LIMIT: RateLimit;
  /** Letters going down and coming back up, and knocks, passed to a partner who's watching. */
  TYPING_LIMIT: RateLimit;
}

/** Routes that never touch a Durable Object. */
const STATELESS = /^\/api\/(health$|played$|words$)/;

/**
 * Routes that need to know whose phone it is (`callerOf` in player.ts). One
 * without a player's cookie is given a list, and asks after every seat it says it has.
 */
const ASKS_WHO = /^\/api\/(opening$|puzzle\/|join($|\/)|down-to-one($|\/)|bot-game$|teams\/bring$)/;

/**
 * What asking `rooms` rooms for their finished games counts for, on top of the
 * request itself. It's less than one each, since someone scrolling back
 * through a long list needs a few pages in a minute.
 */
export const gamesCost = (rooms: number) => Math.ceil(rooms / 3);

/** Whether a request may go ahead, counting it if so. */
export async function mayProceed(request: Request, env: LimitEnv): Promise<boolean> {
  if (env.RATE_LIMITS === 'off') return true;
  const { pathname } = new URL(request.url);
  if (STATELESS.test(pathname)) return true;
  const key = requestKey(request);

  const starting = ['/api/team', '/api/practice/game', '/api/updates', '/api/lab/party'].includes(
    pathname,
  );
  if (starting && request.method === 'POST') {
    if (!(await env.START_LIMIT.limit({ key })).success) return false;
  }
  // These look up every seat in the cookie, so they cost as many as it holds.
  const everySeat =
    pathname === '/api/teams' ||
    pathname.startsWith('/api/teams/') ||
    (request.method === 'POST' && (pathname.startsWith('/api/push') || pathname === '/api/join'));
  const seats = seatsFromRequest(request).length;
  let cost = 1;
  if (everySeat) cost = seats;
  else if (pathname === '/api/practice') cost = practiceSeatsFromRequest(request).length;
  const asksWho = ASKS_WHO.test(pathname) || (starting && pathname === '/api/team');
  if (asksWho && !hasPlayer(request)) cost = Math.max(1, cost, seats) + 1;
  return spend(env, key, Math.max(1, cost));
}
