/**
 * Scores in Down to one, the solo game, kept with the player's list of puzzles
 * (see player.ts) so they outlast the phone's own copy.
 *
 *   GET  /api/down-to-one   the words this player has cleared: { words }
 *   POST /api/down-to-one   adds scores: { words: [{ id, bests }] }, and answers the same
 *   POST /api/down-to-one/played   counts someone as playing: { as: 'hint' } once they've given
 *                                  a hint, or { as: 'guess' } from a friend's
 *
 * The hints behind each score are played again here before it's kept, so a
 * made-up one isn't. One that doesn't hold up is left out without an error.
 */

import { clears, type SoloWord } from '@two-down/game';
import { cleanTimeZone, sameOrigin, todayIn } from '@two-down/pair/server';
import solo from '../../../data/solo.json';
import { lexicon, playedWords } from './api.ts';
import { answer, error, readBody } from './live.ts';
import type { SoloRow } from './metrics.ts';
import type { Env } from './objects.ts';
import { callerOf, knownPlayer, remember, type SoloScore } from './player.ts';

const PATH = '/api/down-to-one';
/** The app sends as many as this at once. Playing hints again takes a moment. */
const MOST_WORDS = 20;
const MOST_BESTS = 20;
const MAX_BODY_BYTES = 32 * 1024;

interface Target {
  word: string;
  offLimits?: string | undefined;
}

/** The word behind an id. One of the daily's only once it's been played. */
function targetFor(id: string, played: readonly string[]): Target | undefined {
  const [, daily, number] = /^(day)?([1-9]\d{0,4})$/.exec(id) ?? [];
  if (number === undefined) return undefined;
  const index = Number(number) - 1;
  if (!daily) return (solo.downToOne as Target[])[index];
  const word = played[index];
  return word === undefined ? undefined : { word };
}

const everyday = solo.everyday as Record<string, string[] | undefined>;

/** The scores in what a phone sent that hold up. */
function checked(raw: unknown, played: readonly string[]): SoloScore[] | null {
  if (!Array.isArray(raw) || raw.length > MOST_WORDS) return null;
  return raw.flatMap((entry: unknown) => {
    const { id, bests } = (entry ?? {}) as { id?: unknown; bests?: unknown };
    if (typeof id !== 'string' || !Array.isArray(bests)) return [];
    const target = targetFor(id, played);
    if (!target) return [];
    const good = bests
      .slice(-MOST_BESTS)
      .filter(
        (hints: unknown): hints is string[] =>
          Array.isArray(hints) &&
          hints.length > 0 &&
          hints.every((h) => typeof h === 'string') &&
          clears(target, hints, everyday[target.word.length] ?? [], lexicon),
      );
    return good.length > 0 ? [{ id, bests: good }] : [];
  });
}

export async function handleDownToOne(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === `${PATH}/played` && request.method === 'POST') {
    return countPlayer(request, env, now);
  }
  if (pathname !== PATH) return null;
  const played = playedWords(now);
  const list = (scores: readonly SoloScore[]) => ({
    words: scores.flatMap(({ id, bests }): SoloWord[] => {
      const target = targetFor(id, played);
      return target ? [{ id, word: target.word, bests }] : [];
    }),
  });

  if (request.method === 'GET') {
    // Someone who's only looking isn't given a list of their own.
    const id = await knownPlayer(request);
    return answer(list(id === null ? [] : await env.PLAYERS.getByName(id).solo()));
  }
  if (request.method !== 'POST') return null;
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  const scores = checked((await readBody(request, MAX_BODY_BYTES))?.words, played);
  if (!scores) return error(400, `Send up to ${MOST_WORDS} words`);
  if (scores.length === 0) return error(422, 'None of those hints leave one word');
  const caller = await callerOf(request, env);
  const kept = await env.PLAYERS.getByName(caller.id).addSolo(scores);
  if (kept.fresh.length > 0) {
    const inOne = kept.fresh.filter((w) => w.bests.at(-1)?.length === 1).length;
    await count(request, env, now, caller.id, { played: 1, cleared: kept.fresh.length, inOne });
  }
  return remember(caller, answer(list(kept.scores)));
}

/** Someone gave their first hint since opening the game, or guessed from a friend's. */
async function countPlayer(request: Request, env: Env, now: Date): Promise<Response> {
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  const as = (await readBody(request))?.as;
  if (as !== 'hint' && as !== 'guess') return error(400, 'Say hint or guess');
  const caller = await callerOf(request, env);
  await count(request, env, now, caller.id, as === 'hint' ? { played: 1 } : { guessed: 1 });
  return remember(caller, answer({ ok: true }));
}

/** Adds to the metrics, on the day it is where the player is. A missed count is logged, and that's all. */
async function count(
  request: Request,
  env: Env,
  now: Date,
  id: string,
  what: Partial<Omit<SoloRow, 'player' | 'date'>>,
): Promise<void> {
  try {
    // Two phones that are one player count as one.
    const player = await env.PLAYERS.getByName(id).whose(id);
    const date = todayIn(cleanTimeZone(request.cf?.timezone), now);
    const row: SoloRow = { player, date, played: 0, guessed: 0, cleared: 0, inOne: 0, ...what };
    await env.METRICS.getByName('all').countSolo(row);
  } catch (cause) {
    console.error('Couldn’t count for metrics', cause);
  }
}
