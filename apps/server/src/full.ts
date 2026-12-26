/**
 * Telling players when the site has used up what its Cloudflare plan allows,
 * rather than that something broke. Durable Objects stop answering then, but
 * the Worker can still say so. (Once the Worker's own requests run out,
 * Cloudflare answers for it, which the app reads for itself: see `fullIn` in
 * apps/web/src/lib/api.ts.)
 */

import { answer } from './live.ts';

/** `today` is over at midnight UTC. `later` is a spending limit, which could be raised at any time. */
export type Full = 'today' | 'later';

/** Whether a request failed because a limit has been reached, from what Cloudflare said. */
export function fullFrom(cause: unknown): Full | null {
  const message = cause instanceof Error ? cause.message : '';
  if (/Durable Objects free tier/i.test(message)) return 'today';
  if (/spending cap for Durable Objects/i.test(message)) return 'later';
  return null;
}

export const fullAnswer = (full: Full) => answer({ error: '2 Down is full', full }, 503);
