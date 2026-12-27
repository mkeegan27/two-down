/**
 * Counts games with the bot for the metrics page. They're played on the phone,
 * so it says when one is started and how it ended.
 *
 *   POST /api/bot-game   { started, over: { won, turns } | null }
 *
 * No words or moves are sent.
 */

import { sameOrigin } from '@two-down/pair/server';
import { answer, error, readBody } from './live.ts';
import type { Env } from './objects.ts';
import { callerOf, playerToday, remember } from './player.ts';

const MAX_BODY_BYTES = 256;
/** More turns than anyone takes, so a made-up number can't spoil the average. */
const MOST_TURNS = 99;

function readGame(body: Record<string, unknown> | null) {
  const { started, over } = body ?? {};
  if (typeof started !== 'boolean') return null;
  if (over === null) return started ? { started, won: null, turns: 0 } : null;
  const { won, turns } = (over ?? {}) as { won?: unknown; turns?: unknown };
  if (typeof won !== 'boolean' || typeof turns !== 'number') return null;
  if (!Number.isInteger(turns) || turns < 1 || turns > MOST_TURNS) return null;
  return { started, won, turns };
}

export async function handleBotGame(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/api/bot-game' || request.method !== 'POST') return null;
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  const game = readGame(await readBody(request, MAX_BODY_BYTES));
  if (!game) return error(400, 'Say what happened in the game');
  const caller = await callerOf(request, env);
  try {
    await env.METRICS.getByName('all').countBot({
      ...(await playerToday(request, env, now, caller.id)),
      started: game.started ? 1 : 0,
      finished: game.won === null ? 0 : 1,
      solved: game.won ? 1 : 0,
      turns: game.won ? game.turns : 0,
    });
  } catch (cause) {
    // A missed count is logged, and that's all.
    console.error('Couldn’t count for metrics', cause);
  }
  return remember(caller, answer({ ok: true }));
}
