/**
 * The puzzle calendar: which puzzle a date gets, and what it's called.
 *
 * Dates are plain `YYYY-MM-DD` strings in the player's own time zone, so a new
 * puzzle arrives at local midnight. Nothing here knows the secret words; those
 * live in the schedule the server holds.
 */

import { daysBetween, weekday, type IsoDate } from '@two-down/pair';
import type { Seat, WordLength } from './index.ts';

/** The first test puzzle. Test puzzles count up from here until launch. */
export const TEST_START: IsoDate = '2026-12-18';

/**
 * Launch day: puzzle No. 1. Every puzzle before it is a test puzzle, so this
 * can go live ahead of the day, and the numbers restart on their own.
 *
 * Moving it means running `pnpm puzzles:build` and committing both. Puzzles
 * already played stay in the list, as test puzzles.
 */
export const LAUNCH_DATE: IsoDate | null = '2026-12-28';

/** Sundays are the 8-letter hard-mode day; every other day is 7 letters. */
export function wordLengthOn(date: IsoDate): WordLength {
  return weekday(date) === 0 ? 8 : 7;
}

/**
 * Whether a pair's game for `date`, with words of `length`, is the day's
 * puzzle. A pair where one has had that already gets words of their own, which
 * are always a different length.
 */
export const isDaysPuzzle = (date: IsoDate, length: number) => length === wordLengthOn(date);

export interface PuzzleNumber {
  /** Counts from 1: on the first test day before launch, on launch day after it. */
  number: number;
  /** True for every puzzle before launch day. */
  test: boolean;
}

/** The puzzle's number, or null for a date before the first puzzle. */
export function puzzleNumber(date: IsoDate): PuzzleNumber | null {
  if (LAUNCH_DATE !== null && daysBetween(LAUNCH_DATE, date) >= 0) {
    return { number: daysBetween(LAUNCH_DATE, date) + 1, test: false };
  }
  const sinceTestStart = daysBetween(TEST_START, date);
  return sinceTestStart >= 0 ? { number: sinceTestStart + 1, test: true } : null;
}

/** What players see: "Test puzzle 3" before launch, "No. 3" after. */
export function puzzleLabel(date: IsoDate): string | null {
  const n = puzzleNumber(date);
  if (!n) return null;
  return n.test ? `Test puzzle ${n.number}` : `No. ${n.number}`;
}

/** Seat 1 goes first on odd-numbered puzzles and seat 2 on even ones, so it alternates daily. */
export function firstSeatOn(date: IsoDate): Seat {
  return (puzzleNumber(date)?.number ?? 1) % 2 === 1 ? 1 : 2;
}
