/**
 * Counting requests against the address they come from, with one of
 * Cloudflare's rate limiting bindings, so one address can't use up the day's
 * Durable Object allowance. Each game decides which of its routes count.
 */

export interface LiveLimitEnv {
  /** Everything that reaches a Durable Object, including messages sent into a game room. */
  LIVE_LIMIT: RateLimit;
  /** 'off' only in end-to-end tests, where every phone shares one address. */
  RATE_LIMITS?: string;
}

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
export async function spend(env: LiveLimitEnv, key: string, cost = 1): Promise<boolean> {
  if (env.RATE_LIMITS === 'off') return true;
  return (await env.LIVE_LIMIT.limit({ key, delta: cost })).success;
}
