/**
 * Starting a game with a hint: whoever starts a team can spell the first hint
 * for their friend's word before the team exists, then send it with the
 * invite.
 *
 *   GET /api/opening?timeZone=…            the starter's tiles for today
 *   GET /api/opening?timeZone=…&hint=stove the same with the hint played, or why not
 *
 * Nothing is stored until the invite is sent (`POST /api/team` with the hint),
 * so looking at the tiles and leaving costs nothing. Like the game room, it
 * only ever sends the starter's own view, never their own word.
 */

import { addDays, parseClientMessage, viewFor, type IsoDate } from '@two-down/game';
import { cleanTimeZone, MAX_SEATS, seatsFromRequest, todayIn } from '@two-down/pair/server';
import { json, lexicon, puzzleOn } from './api.ts';
import { judge, newRoom, type Outcome, type RoomRecord } from './referee.ts';
import type { TeamRecord } from './teams.ts';

/** `date`'s game with `word` played as the starter's first hint, or null if there's no such game. */
export function openWithHint(teamId: string, date: IsoDate, word: unknown): Outcome | null {
  const puzzle = puzzleOn(date);
  // Read as any other move would be.
  const message = parseClientMessage(
    JSON.stringify({ type: 'move', turn: 1, move: { kind: 'hint', word } }),
  );
  if (!puzzle || !message) return null;
  return judge(newRoom(teamId, date, puzzle, { opening: true }), 1, message, lexicon);
}

/**
 * The game that `opening` started, with `word` played as the friend's answer,
 * or untouched without one. For a friend trying out a hint before they join;
 * the game itself hears about it only once they have. Null if it can't be read.
 */
export function answerHint(
  opening: NonNullable<TeamRecord['opening']>,
  word: string | null,
): Outcome | null {
  const opened = openWithHint('', opening.date, opening.hint.word);
  if (opened?.kind !== 'changed' || word === null) return opened;
  const message = parseClientMessage(
    JSON.stringify({ type: 'move', turn: 2, move: { kind: 'hint', word } }),
  );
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
  };
}

/**
 * Whether an invite sent now may carry a hint for `date`'s puzzle. Yesterday
 * counts, for a hint spelled just before midnight and sent just after.
 */
export function mayOpen(date: unknown, today: IsoDate): date is IsoDate {
  return date === today || date === addDays(today, -1);
}

export function handleOpening(request: Request, now: Date = new Date()): Response | null {
  const url = new URL(request.url);
  if (url.pathname !== '/api/opening' || request.method !== 'GET') return null;
  const answer = (body: unknown, status = 200) =>
    json(body, { status, headers: { 'cache-control': 'private, no-store' } });

  // Said now, rather than after they've spelled a hint.
  if (seatsFromRequest(request).length >= MAX_SEATS) {
    return answer({ error: 'This phone is on too many teams' }, 409);
  }
  const date = todayIn(cleanTimeZone(url.searchParams.get('timeZone')), now);
  const puzzle = puzzleOn(date);
  if (!puzzle) return answer({ error: 'No puzzle today' }, 404);

  const word = url.searchParams.get('hint');
  if (word === null) {
    const room = newRoom('', date, puzzle, { opening: true });
    return answer({ date, view: viewFor(room.state, 1) });
  }
  const outcome = openWithHint('', date, word);
  if (!outcome) return answer({ error: 'Send a word' }, 400);
  if (outcome.kind === 'refused') {
    const { reason, detail } = outcome.reply;
    return answer({ refused: reason, detail });
  }
  return answer({ date, view: viewFor(outcome.room.state, 1) });
}
