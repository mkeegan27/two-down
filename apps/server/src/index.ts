/**
 * The 2 Down Worker. Static files are served by Cloudflare before this runs;
 * only /api/* requests arrive here.
 *
 * - `api.ts`: stateless routes (health, the one-phone puzzle, word checks).
 * - `live.ts`: two-phone routes (teams, join links, the game room socket).
 * - `practice-live.ts`: practice mode, hidden until a practice link unlocks a phone.
 * - `metrics-live.ts`: the private metrics page.
 * - `objects.ts`: the Durable Objects those routes reach.
 */
import { handle } from './api.ts';
import { handleLive } from './live.ts';
import { handleMetrics } from './metrics-live.ts';
import { handlePractice } from './practice-live.ts';
import type { Env } from './objects.ts';

export { GameRoom, JoinCodes, Metrics, Practice, Team } from './objects.ts';

export default {
  async fetch(request, env) {
    return (
      (await handlePractice(request, env)) ??
      (await handleMetrics(request, env)) ??
      (await handleLive(request, env)) ??
      handle(request)
    );
  },
} satisfies ExportedHandler<Env>;
