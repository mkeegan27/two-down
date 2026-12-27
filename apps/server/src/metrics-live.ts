/**
 * The private metrics page (see metrics.ts for what's counted).
 *
 *   GET /api/metrics?key=   remembers the key on this phone, then opens the page
 *   GET /api/metrics        the page, for a phone that has the key
 *   GET /api/metrics/link   the page's link, with `authorization: Bearer <PRACTICE_ADMIN_TOKEN>`
 *
 * The key is derived from the admin token, so there's no second secret to
 * set, and a leaked link shows these numbers but can't be used as the token.
 * Without the key, every route answers 404 like one that doesn't exist.
 */

import {
  cleanTimeZone,
  cookieValue,
  privateCookie,
  sameString,
  sha256,
  todayIn,
} from '@two-down/pair/server';
import { notFound } from './api.ts';
import { answer } from './live.ts';
import { metricsReport } from './metrics.ts';
import { metricsPage } from './metrics-page.ts';
import type { Env } from './objects.ts';
import { isAdmin } from './practice-live.ts';

const METRICS_COOKIE = 'metrics';

/** Handles a metrics route, or returns null for the other routes to take. */
export async function handleMetrics(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/metrics' && url.pathname !== '/api/metrics/link') return null;
  if (!env.PRACTICE_ADMIN_TOKEN || request.method !== 'GET') return notFound();
  const key = await sha256(`metrics:${env.PRACTICE_ADMIN_TOKEN}`);

  if (url.pathname === '/api/metrics/link') {
    return (await isAdmin(request, env)) ? answer({ path: `/api/metrics?key=${key}` }) : notFound();
  }

  const given = url.searchParams.get('key');
  if (given !== null) {
    if (!sameString(given, key)) return notFound();
    // Keeps the key out of the address bar, so it isn't in a screenshot or a shared tab.
    return new Response(null, {
      status: 303,
      headers: {
        location: '/api/metrics',
        'set-cookie': privateCookie(METRICS_COOKIE, key, url),
        'cache-control': 'private, no-store',
      },
    });
  }
  if (!sameString(cookieValue(request, METRICS_COOKIE) ?? '', key)) return notFound();

  // "Today" where the reader is.
  const today = todayIn(cleanTimeZone(request.cf?.timezone), now);
  const { pairs, games, extras, solo, landed, visitors, bot } =
    await env.METRICS.getByName('all').rows();
  const report = metricsReport(pairs, games, today, extras, solo, landed, visitors, bot);
  return new Response(metricsPage(report), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'private, no-store',
      'content-security-policy':
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
    },
  });
}
