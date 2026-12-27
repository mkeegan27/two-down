/**
 * Counting visits, for the funnel on the metrics page (see funnel.ts).
 *
 *   POST /api/visit   the site was opened: { new, invited }. The app sends it once a day.
 *
 * A first visit adds one to the day's count, and leaves a cookie with the date
 * and whether it was from an invite, the same for everyone who came that day
 * that way. Starting or joining a game turns the cookie into a row in the
 * funnel. After that, a visit only matters if it's the day someone comes back.
 */

import {
  cleanTimeZone,
  cookieValue,
  privateCookie,
  sameOrigin,
  seatsFromRequest,
  todayIn,
} from '@two-down/pair/server';
import { error, readBody } from './live.ts';
import type { Env } from './objects.ts';
import { knownPlayer } from './player.ts';

const VISIT_COOKIE = 'visit';
/** What the cookie says once someone is in the funnel. */
const IN = 'in';

/**
 * Programs that say so: search engines, link previews, and page testers. Most
 * never run the app's script, so they don't get this far. Cubot makes phones.
 */
const BOT =
  /(?<!cu)bot\b|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp\//i;

export const isBot = (userAgent: string | null) => !userAgent || BOT.test(userAgent);

/** Handles a visit, or returns null for the other routes to take. */
export async function handleVisit(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/visit' || request.method !== 'POST') return null;
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  const body = await readBody(request);
  if (!body) return error(400, 'Send { new, invited }');

  const headers = new Headers({ 'cache-control': 'private, no-store' });
  const done = () => new Response(null, { status: 204, headers });
  if (isBot(request.headers.get('user-agent'))) return done();

  const date = todayIn(cleanTimeZone(request.cf?.timezone), now);
  const metrics = env.METRICS.getByName('all');
  const known =
    cookieValue(request, VISIT_COOKIE) !== undefined || seatsFromRequest(request).length > 0;
  if (body.new === true && !known) {
    const invited = body.invited === true;
    await metrics.landed(date, invited ? 1 : 0);
    const from = `${date}.${invited ? 'invite' : 'own'}`;
    headers.append('set-cookie', privateCookie(VISIT_COOKIE, from, url));
    return done();
  }
  const player = await knownPlayer(request);
  if (player !== null) await metrics.visited(player, date);
  return done();
}

/**
 * Puts someone who has just started a game, or joined one, in the funnel, if
 * their first visit was counted. A missed count is logged, and that's all.
 */
export async function enterFunnel(
  request: Request,
  env: Env,
  player: string,
  how: 'started' | 'joined',
  response: Response,
): Promise<Response> {
  const cookie = cookieValue(request, VISIT_COOKIE) ?? '';
  const [, landed, from] = /^(\d{4}-\d{2}-\d{2})\.(own|invite)$/.exec(cookie) ?? [];
  if (landed === undefined) return response;
  try {
    await env.METRICS.getByName('all').entered(
      player,
      landed,
      from === 'invite' ? 1 : 0,
      how === 'joined' ? 1 : 0,
    );
    response.headers.append('set-cookie', privateCookie(VISIT_COOKIE, IN, new URL(request.url)));
  } catch (cause) {
    console.error('Couldn’t count for metrics', cause);
  }
  return response;
}
