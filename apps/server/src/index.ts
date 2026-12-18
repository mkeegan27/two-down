/**
 * The 2 Down Worker. Static files are served by Cloudflare before this runs;
 * only /api/* requests arrive here.
 *
 * - `api.ts`: stateless routes (health, the one-phone puzzle, word checks).
 * - `live.ts`: two-phone routes (teams, join links, the game room socket).
 * - `objects.ts`: the Team and GameRoom Durable Objects those routes reach.
 */
import { handle } from './api.ts';
import { handleLive } from './live.ts';
import type { Env } from './objects.ts';

export { GameRoom, JoinCodes, Team } from './objects.ts';

export default {
  async fetch(request, env) {
    return (await handleLive(request, env)) ?? handle(request);
  },
} satisfies ExportedHandler<Env>;
