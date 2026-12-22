/**
 * Turning notifications on and off. A phone turns them on once, for every
 * daily team it has a seat on.
 *
 *   GET  /api/push       the public key a browser subscribes with
 *   POST /api/push       notify this phone: the browser's PushSubscription as JSON
 *   POST /api/push/stop  stop: { endpoint }
 */

import { sameOrigin, seatsFromRequest, sha256 } from './auth.ts';
import { answer, error, readBody } from './live.ts';
import type { Env } from './objects.ts';
import { parseSubscriber } from './push.ts';

/** Some browsers' endpoints are several hundred characters. */
const MAX_SUBSCRIPTION_BYTES = 2048;

export async function handlePush(request: Request, env: Env): Promise<Response | null> {
  const { pathname, origin } = new URL(request.url);
  if (pathname !== '/api/push' && pathname !== '/api/push/stop') return null;

  if (request.method === 'GET' && pathname === '/api/push') {
    return answer({ key: await env.PUSH.getByName('all').publicKey() });
  }
  if (request.method !== 'POST') return error(405, 'Method not allowed');
  if (!sameOrigin(request)) return error(403, 'Wrong origin');

  const body = await readBody(request, MAX_SUBSCRIPTION_BYTES);
  const stopping = pathname === '/api/push/stop';
  const subscriber = stopping ? null : parseSubscriber(body, origin);
  if (!stopping && !subscriber) return error(400, 'Send a push subscription');
  const endpoint = body?.endpoint;
  if (typeof endpoint !== 'string') return error(400, 'Send { endpoint }');

  await Promise.all(
    seatsFromRequest(request).map(async ({ teamId, seat, token }) => {
      const team = env.TEAMS.getByName(teamId);
      const hash = await sha256(token);
      await (subscriber
        ? team.subscribe(seat, hash, subscriber)
        : team.unsubscribe(seat, hash, endpoint));
    }),
  );
  return new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
}
