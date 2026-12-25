/**
 * The share card: a finished game as a few lines of emoji, for pasting into
 * a group chat. It shows the shape of the game and never a letter of it.
 *
 *   2 Down · Test puzzle 3
 *   6/9
 *   🟣 Me · 🔷 Sam
 *
 *   🟣 🟩🟩🟩🟧
 *   🔷 ⬜🟧🟩⬜⬜
 *   🟣 ❌
 *   …
 *
 * The line under the score says whose mark is whose, sender first. On one phone
 * nobody knows who is sending, so it gives both names.
 *
 * One row per turn: a mark for who took it, then the hint's tile colors, or
 * ✅ / ❌ for a guess. A pass is free, so it has no row, and the rows add up to
 * the score.
 */

import { type IsoDate, partnerOf } from '@two-down/pair';
import { puzzleLabel, wordLengthOn } from './calendar.ts';
import type { TileColor } from './color.ts';
import { type Turn, turnsTaken } from './game.ts';
import type { Seat } from './index.ts';

/** Told apart by shape as well as color, since purple and blue are about as bright. */
export const SEAT_DOT: Record<Seat, string> = { 1: '🟣', 2: '🔷' };

export const TILE_SQUARE: Record<TileColor, string> = { green: '🟩', yellow: '🟧', grey: '⬜' };

/** Whose mark is whose on the card, in the order to list them. */
export type SharePlayers = readonly { seat: Seat; name: string }[];

/**
 * `me` is the sender's seat, listed first as "Me", or null when one phone was
 * shared and it could be either of them.
 */
export function sharePlayers(names: Readonly<Record<Seat, string>>, me: Seat | null): SharePlayers {
  if (me === null) return [1, 2].map((s) => ({ seat: s as Seat, name: names[s as Seat] }));
  const them = partnerOf(me);
  return [
    { seat: me, name: 'Me' },
    { seat: them, name: names[them] },
  ];
}

/** One turn on the card, without its letters. */
export type ShareRow =
  | { seat: Seat; kind: 'hint'; colors: TileColor[] }
  | { seat: Seat; kind: 'guess'; correct: boolean };

export function shareRows(turns: readonly Turn[]): ShareRow[] {
  return turns.flatMap((turn): ShareRow[] => {
    switch (turn.kind) {
      case 'hint':
        return [{ seat: turn.seat, kind: 'hint', colors: [...turn.colors] }];
      case 'guess':
        return [{ seat: turn.seat, kind: 'guess', correct: turn.correct }];
      case 'pass':
        return [];
    }
  });
}

/**
 * The score: turns used out of the cap, like `6/9`. A game past the cap
 * reads `12/9`; one not solved reads `X/9`.
 */
export function shareScore(turns: number, won: boolean, maxTurns: number): string {
  return `${won ? turns : 'X'}/${maxTurns}`;
}

function rowText(row: ShareRow): string {
  const mark =
    row.kind === 'hint'
      ? row.colors.map((c) => TILE_SQUARE[c]).join('')
      : row.correct
        ? '✅'
        : '❌';
  return `${SEAT_DOT[row.seat]} ${mark}`;
}

/**
 * What a game is called: "No. 3" for the day's puzzle, or its date for words
 * of the pair's own, which are always a different length from the day's.
 */
export function gameLabel(date: IsoDate, length: number): string | null {
  if (length === wordLengthOn(date)) return puzzleLabel(date);
  const [, month = 1, day = 1] = date.split('-').map(Number);
  return `${MONTHS[month - 1] ?? ''} ${day}`;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** The whole card as text, ready to paste. `url` goes on the last line when given. */
export function shareText(options: {
  turns: readonly Turn[];
  won: boolean;
  maxTurns: number;
  players: SharePlayers;
  /** What to call the game: see `gameLabel`. */
  label: string | null;
  url?: string;
}): string {
  const { turns, won, maxTurns, players, label, url } = options;
  const lines = [
    label ? `2 Down · ${label}` : '2 Down',
    shareScore(turnsTaken(turns), won, maxTurns),
    players.map((p) => `${SEAT_DOT[p.seat]} ${p.name}`).join(' · '),
    '',
    ...shareRows(turns).map(rowText),
  ];
  if (url) lines.push('', url);
  return lines.join('\n');
}

/** What to text a partner who isn't looking, once it's their turn. Never the word itself. */
export function nudgeText(lastTurn: 'hint' | 'guess' | 'pass' | null): string {
  return lastTurn === 'hint'
    ? 'I left you a hint in 2 Down. Your turn.'
    : 'It’s your turn in 2 Down.';
}

/** What goes with a join link that has a hint waiting in it: its colors, never its letters. */
export function inviteText(colors: readonly TileColor[]): string {
  const squares = colors.map((c) => TILE_SQUARE[c]).join('');
  return `I left you a hint in 2 Down. Your turn.\n${squares}`;
}
