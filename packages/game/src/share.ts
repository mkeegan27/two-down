/**
 * The share card: a finished game as a few lines of emoji, for pasting into
 * a group chat. It shows the shape of the game and never a letter of it.
 *
 *   2 Down · Test puzzle 3
 *   6/9
 *   🟣 Me · 🔵 Sam
 *
 *   🟣 🟩🟩🟩🟧
 *   🔵 ⬜🟧🟩⬜⬜
 *   🟣 ❌
 *   …
 *
 * The line under the score says whose dot is whose, sender first. On one phone
 * nobody knows who is sending, so it gives both names.
 *
 * One row per turn: a dot for who took it, then the hint's tile colors, or
 * ✅ / ❌ for a guess, or ➖ for a pass.
 */

import { type IsoDate, partnerOf } from '@two-down/pair';
import { puzzleLabel } from './calendar.ts';
import type { TileColor } from './color.ts';
import type { Turn } from './game.ts';
import type { Seat } from './index.ts';

export const SEAT_DOT: Record<Seat, string> = { 1: '🟣', 2: '🔵' };

export const TILE_SQUARE: Record<TileColor, string> = { green: '🟩', yellow: '🟧', grey: '⬜' };

/** Whose dot is whose on the card, in the order to list them. */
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
  | { seat: Seat; kind: 'guess'; correct: boolean }
  | { seat: Seat; kind: 'pass' };

export function shareRows(turns: readonly Turn[]): ShareRow[] {
  return turns.map((turn): ShareRow => {
    switch (turn.kind) {
      case 'hint':
        return { seat: turn.seat, kind: 'hint', colors: [...turn.colors] };
      case 'guess':
        return { seat: turn.seat, kind: 'guess', correct: turn.correct };
      case 'pass':
        return { seat: turn.seat, kind: 'pass' };
    }
  });
}

/**
 * The score: turns used out of the cap, like `6/9`. A game past the cap
 * (allowed while playtesting) reads `12/9`; one not solved reads `X/9`.
 */
export function shareScore(turns: number, won: boolean, maxTurns: number): string {
  return `${won ? turns : 'X'}/${maxTurns}`;
}

function rowText(row: ShareRow): string {
  const mark =
    row.kind === 'hint'
      ? row.colors.map((c) => TILE_SQUARE[c]).join('')
      : row.kind === 'guess'
        ? row.correct
          ? '✅'
          : '❌'
        : '➖';
  return `${SEAT_DOT[row.seat]} ${mark}`;
}

/** The whole card as text, ready to paste. `url` goes on the last line when given. */
export function shareText(options: {
  date: IsoDate;
  turns: readonly Turn[];
  won: boolean;
  maxTurns: number;
  players: SharePlayers;
  url?: string;
}): string {
  const { date, turns, won, maxTurns, players, url } = options;
  const label = puzzleLabel(date);
  const lines = [
    label ? `2 Down · ${label}` : '2 Down',
    shareScore(turns.length, won, maxTurns),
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
  return `I left you a hint in 2 Down. Can you get your word?\n${squares}`;
}
