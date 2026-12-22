/**
 * Rate limits, so one address can't use up the day's Durable Object allowance
 * and stop everyone's games. Two of Cloudflare's rate limiting bindings (set
 * in wrangler.jsonc) do the counting:
 *
 * - `LIVE_LIMIT`: everything that reaches a Durable Object, including messages
 *   sent into a game room.
 * - `START_LIMIT`: starting a team or a practice game, which stores the most, and
 *   signing up for 2 Down Plus, which sends an email.
 *
 * The counts are approximate and kept per Cloudflare location, which is fine
 * for stopping a flood. Wrong join codes have a stricter count (see codes.ts).
 */

import { practiceSeatsFromRequest, seatsFromRequest } from './auth.ts';

export interface LimitEnv {
  LIVE_LIMIT: RateLimit;
  START_LIMIT: RateLimit;
  /** 'off' only in end-to-end tests, where every phone shares one address. */
  RATE_LIMITS?: string;
}

/** Routes that never touch a Durable Object. */
const STATELESS = /^\/api\/(health$|words$|opening$|puzzle\/)/;

/**
 * Who a request counts against. An IPv6 customer gets at least a /64, which is
 * more addresses than anyone could count, so all of a /64 counts as one.
 */
export function addressKey(address: string | null): string {
  if (!address) return 'unknown';
  if (!address.includes(':')) return address;
  const [head = '', tail] = address.toLowerCase().split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const groups = [...start, ...Array<string>(zeros).fill('0'), ...end];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

export const requestKey = (request: Request) => addressKey(request.headers.get('cf-connecting-ip'));

/** Counts `cost` against an address's live allowance. False once it's spent. */
export async function spend(env: LimitEnv, key: string, cost = 1): Promise<boolean> {
  if (env.RATE_LIMITS === 'off') return true;
  return (await env.LIVE_LIMIT.limit({ key, delta: cost })).success;
}

/** Whether a request may go ahead, counting it if so. */
export async function mayProceed(request: Request, env: LimitEnv): Promise<boolean> {
  if (env.RATE_LIMITS === 'off') return true;
  const { pathname, searchParams } = new URL(request.url);
  if (STATELESS.test(pathname)) return true;
  const key = requestKey(request);

  const starting = ['/api/team', '/api/practice/game', '/api/plus'].includes(pathname);
  if (starting && request.method === 'POST') {
    if (!(await env.START_LIMIT.limit({ key })).success) return false;
  }
  // These look up every seat in the cookie, so they cost as many as it holds.
  const everySeat =
    pathname === '/api/teams' ||
    (pathname === '/api/room' && searchParams.has('extra')) ||
    (request.method === 'POST' &&
      (pathname.startsWith('/api/push') ||
        ['/api/team', '/api/join', '/api/team/extra'].includes(pathname)));
  const seats = everySeat
    ? seatsFromRequest(request).length
    : pathname === '/api/practice'
      ? practiceSeatsFromRequest(request).length
      : 1;
  return spend(env, key, Math.max(1, seats));
}
