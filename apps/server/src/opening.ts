/**
 * Starting a game with a hint: whoever starts a team can spell the first hint
 * for their friend's word before the team exists, then send it with the
 * invite.
 *
 *   GET /api/opening                the starter's tiles
 *   GET /api/opening?hint=stove     the same with the hint played, or why not
 *
 * The words come from the ones kept for invites, never the day's: nobody knows
 * yet who will open it, or who they've played today. They're the starter's
 * until they send a hint for them, so leaving and coming back uses up nothing.
 * Like the game room, it only ever sends the starter's own view, never their
 * own word.
 *
 * The one-phone game is here too, since its words also depend on who's asking:
 *
 *   GET /api/puzzle/:date           the day's puzzle, or other words if this player has had it
 */

import { parseClientMessage, viewFor, type ClientMessage, type IsoDate } from '@two-down/game';
import { MAX_SEATS, seatsFromRequest } from '@two-down/pair/server';
import { EXTRA_COUNT, handle, json, lexicon, puzzleFrom } from './api.ts';
import type { Env } from './objects.ts';
import { callerOf, remember } from './player.ts';
import { judge, newRoom, type Outcome, type RoomRecord } from './referee.ts';
import type { TeamRecord } from './teams.ts';
import { dayKey, invitePool, ownKey, pairPool, pickFor, type PuzzleKey } from './words.ts';

const FIRST_GAME = { n: 1, by: 1, invite: true } as const;

const hintMessage = (turn: number, word: unknown): ClientMessage | null =>
  parseClientMessage(JSON.stringify({ type: 'move', turn, move: { kind: 'hint', word } }));

/** The friend's answer to the hint in an invite, as a phone would send it. Null if it can't be read. */
export const answerMessage = (word: unknown) => hintMessage(2, word);

/** A new team's first game, on `puzzle`, with `word` played as the starter's hint. Null if it can't be read. */
export function openWithHint(
  teamId: string,
  date: IsoDate,
  puzzle: PuzzleKey,
  word: unknown,
): Outcome | null {
  const words = puzzleFrom(puzzle);
  // Read as any other move would be.
  const message = hintMessage(1, word);
  if (!words || !message) return null;
  const room = newRoom(teamId, date, words, { opening: true, extra: FIRST_GAME });
  return judge(room, 1, message, lexicon);
}

/** The words the hint in a team's invite is for. */
export function openingKey(team: TeamRecord): PuzzleKey {
  const game = team.opening?.game === undefined ? null : team.extras?.[team.opening.game - 1];
  return game ? ownKey(game.puzzle) : dayKey(team.opening?.date ?? '');
}

/**
 * The game that `opening` started, with `word` played as the friend's answer,
 * or untouched without one. For a friend trying out a hint before they join;
 * the game itself hears about it only once they have. Null if it can't be read.
 */
export function answerHint(
  puzzle: PuzzleKey,
  opening: NonNullable<TeamRecord['opening']>,
  word: string | null,
): Outcome | null {
  const opened = openWithHint('', opening.date, puzzle, opening.hint.word);
  if (opened?.kind !== 'changed' || word === null) return opened;
  const message = answerMessage(word);
  return message && judge(opened.room, 2, message, lexicon);
}

/** What the team keeps about the hint it opened with, to show on the invite. */
export function openingOf(room: RoomRecord): NonNullable<TeamRecord['opening']> | null {
  const turn = room.state.turns[0];
  if (turn?.kind !== 'hint') return null;
  return {
    date: room.date,
    hint: { word: turn.word, colors: turn.colors },
    length: room.state.puzzle.words[1].word.length,
    game: FIRST_GAME.n,
  };
}

export async function handleOpening(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/opening' || request.method !== 'GET') return null;
  const answer = (body: unknown, status = 200) =>
    json(body, { status, headers: { 'cache-control': 'private, no-store' } });

  // Said now, rather than after they've spelled a hint.
  if (seatsFromRequest(request).length >= MAX_SEATS) {
    return answer({ error: 'This phone is on too many teams' }, 409);
  }
  if (EXTRA_COUNT < 1) return answer({ error: 'No words for invites yet' }, 404);
  const caller = await callerOf(request, env);
  const puzzle = await env.PLAYERS.getByName(caller.id).opening(invitePool(EXTRA_COUNT, caller.id));
  const words = puzzleFrom(puzzle);
  if (!words) return answer({ error: 'No words for invites yet' }, 404);

  const word = url.searchParams.get('hint');
  // `date` is what a page opened before invites had words of their own calls it.
  const opening = (room: RoomRecord) =>
    remember(caller, answer({ puzzle, date: puzzle, view: viewFor(room.state, 1) }));
  if (word === null) {
    return opening(newRoom('', '', words, { opening: true, extra: FIRST_GAME }));
  }
  const outcome = openWithHint('', '', puzzle, word);
  if (!outcome) return answer({ error: 'Send a word' }, 400);
  if (outcome.kind === 'refused') {
    const { reason, detail } = outcome.reply;
    return answer({ refused: reason, detail });
  }
  return opening(outcome.room);
}

/**
 * The puzzle for passing one phone between two players. It counts as the
 * phone's owner having had the day's, and if they've had it already with a
 * partner, they get other words. Asking again gets the same ones.
 */
export async function handleOnePhone(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  const date = /^\/api\/puzzle\/([^/]+)$/.exec(new URL(request.url).pathname)?.[1];
  if (date === undefined || request.method !== 'GET') return null;
  const days = handle(request, now);
  if (!days.ok) return days;
  const caller = await callerOf(request, env);
  const puzzle = await pickFor(
    [env.PLAYERS.getByName(caller.id)],
    [dayKey(date), ...pairPool(EXTRA_COUNT, caller.id)],
    `one-phone:${date}`,
  );
  const words = puzzleFrom(puzzle)?.words;
  return remember(
    caller,
    json({ date, words }, { headers: { 'cache-control': 'private, no-store' } }),
  );
}
