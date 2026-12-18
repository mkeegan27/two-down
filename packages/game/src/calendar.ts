/**
 * The puzzle calendar: which puzzle a date gets, and what it's called.
 *
 * Dates are plain `YYYY-MM-DD` strings in the player's own time zone, so a new
 * puzzle arrives at local midnight. Nothing here knows the secret words; those
 * live in the schedule the server holds.
 */

import type { WordLength } from './index.ts';

/** A calendar date, `YYYY-MM-DD`. */
export type IsoDate = string;

/** The first test puzzle. Test puzzles count up from here until launch. */
export const TEST_START: IsoDate = '2026-12-18';

/**
 * Launch day: puzzle No. 1. Until it's set, every puzzle is a test puzzle.
 *
 * To launch: set this, run `pnpm puzzles:schedule` to build a fresh schedule
 * from this date, and commit both. From then on past puzzles are frozen.
 */
export const LAUNCH_DATE: IsoDate | null = null;

/** The date the schedule starts on: launch day once it's set, the first test day until then. */
export function scheduleStart(): IsoDate {
  return LAUNCH_DATE ?? TEST_START;
}

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toUtcMs(date: IsoDate): number {
  if (!ISO_DATE.test(date)) throw new RangeError(`Not a YYYY-MM-DD date: ${date}`);
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`Not a real date: ${date}`);
  }
  return ms;
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/** The date `days` after `date`. */
export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 0 for Sunday through 6 for Saturday, as in `Date#getDay`. */
export function weekday(date: IsoDate): number {
  return new Date(toUtcMs(date)).getUTCDay();
}

/** Today's date in the time zone this code runs in. */
export function localToday(now: Date = new Date()): IsoDate {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Sundays are the 8-letter hard-mode day; every other day is 7 letters. */
export function wordLengthOn(date: IsoDate): WordLength {
  return weekday(date) === 0 ? 8 : 7;
}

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
