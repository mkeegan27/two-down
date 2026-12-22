/**
 * The puzzle list: one puzzle per day, in order, from the first day on. Past
 * puzzles are never changed or dropped, so any day ever played can be looked
 * up again by its date.
 */

import { type IsoDate, daysBetween } from '@two-down/pair';
import type { PuzzleWord } from './game.ts';

export interface DailyPuzzle {
  date: IsoDate;
  /** Seat 1 solves the first word, seat 2 the second. */
  words: readonly [PuzzleWord, PuzzleWord];
}

export interface PuzzleList {
  /**
   * True for the committed samples, which repeat forever in whole weeks. The
   * live site's list is dated, and has nothing outside its dates.
   */
  sample?: boolean;
  schedule: { start: IsoDate; puzzles: readonly DailyPuzzle[] };
}

/** The puzzle for `date`, past or future, if there is one. */
export function puzzleFor(list: PuzzleList, date: IsoDate): DailyPuzzle | undefined {
  const { start, puzzles } = list.schedule;
  const day = daysBetween(start, date);
  if (!list.sample) return puzzles[day];
  const { length } = puzzles;
  const found = puzzles[((day % length) + length) % length];
  return found && { date, words: found.words };
}
