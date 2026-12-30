/**
 * The 2 Down Worker. Static files are served by Cloudflare before this runs;
 * only /api/* requests arrive here.
 *
 * - `api.ts`: stateless routes (health, the one-phone puzzle, word checks).
 * - `live.ts`: two-phone routes (teams, join links, the game room socket).
 * - `lab.ts`: the live room for games being tried out in the lab.
 * - `opening.ts`: the first hint, spelled before the invite is sent.
 * - `down-to-one.ts`: scores in the solo game.
 * - `push-live.ts`: turning "your turn" notifications on and off.
 * - `updates-live.ts`: the email sign-up for updates.
 * - `practice-live.ts`: practice mode, hidden until a practice link unlocks a phone.
 * - `party-live.ts`: the hint party, a prototype that nothing in the app links to.
 * - `metrics-live.ts`: the private metrics page.
 * - `visits-live.ts`: counting visits, for the funnel on that page.
 * - `full.ts`: what to say once the plan's daily limits are used up.
 * - `limits.ts`: rate limits, checked before any of them.
 * - `objects.ts`: the Durable Objects those routes reach.
 */
import { handle } from './api.ts';
import { handleBotGame } from './bot-games.ts';
import { handleDownToOne } from './down-to-one.ts';
import { fullAnswer, fullFrom } from './full.ts';
import { mayProceed } from './limits.ts';
import { handleLab } from './lab.ts';
import { error, handleLive } from './live.ts';
import { handleMetrics } from './metrics-live.ts';
import { handleVisit } from './visits-live.ts';
import { handleUpdates } from './updates-live.ts';
import { handlePractice } from './practice-live.ts';
import { handleParty } from './party-live.ts';
import { handleOnePhone, handleOpening } from './opening.ts';
import { handlePush } from './push-live.ts';
import type { Env } from './objects.ts';

export { GameRoom, JoinCodes, Metrics, Practice, Push, Team } from './objects.ts';
export { LabRoom } from './lab.ts';
export { Party } from './party-object.ts';
export { Player } from './player.ts';

export default {
  async fetch(request, env) {
    let response: Response;
    try {
      response = (await mayProceed(request, env))
        ? await route(request, env)
        : error(429, 'Too many requests. Wait a minute.');
    } catch (cause) {
      console.error('Couldn’t answer a request', cause);
      const full = fullFrom(cause);
      response = full ? fullAnswer(full) : error(500, 'Something went wrong');
    }
    return response.status === 404 && wantsPage(request)
      ? notFoundPage(request, env, response)
      : response;
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env): Promise<Response> {
  return (
    (await handlePractice(request, env)) ??
    (await handleMetrics(request, env)) ??
    (await handleVisit(request, env)) ??
    (await handlePush(request, env)) ??
    (await handleParty(request, env)) ??
    (await handleUpdates(request, env)) ??
    (await handleLive(request, env)) ??
    (await handleLab(request, env)) ??
    (await handleOpening(request, env)) ??
    (await handleOnePhone(request, env)) ??
    (await handleDownToOne(request, env)) ??
    (await handleBotGame(request, env)) ??
    handle(request)
  );
}

/** Whether a person opened this address in a browser, rather than the app fetching it. */
const wantsPage = (request: Request) =>
  request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html');

/** The site's own not-found page, in place of the API's JSON. */
async function notFoundPage(request: Request, env: Env, fallback: Response): Promise<Response> {
  // No static file has an /api address, so this finds 404.html.
  const page = await env.ASSETS?.fetch(new Request(request.url));
  return page?.status === 404 ? page : fallback;
}
