import { describe, expect, it } from 'vitest';
import {
  LAUNCH_DATE,
  TEST_START,
  firstSeatOn,
  puzzleLabel,
  puzzleNumber,
  isDaysPuzzle,
  wordLengthOn,
} from './calendar.ts';
import { addDays } from '@two-down/pair';
import { EXTRA_LENGTH } from './index.ts';

describe('calendar', () => {
  it('makes Sunday the 8-letter day', () => {
    expect(wordLengthOn('2026-12-20')).toBe(8); // a Sunday
    expect(wordLengthOn('2026-12-21')).toBe(7);
  });

  it('tells the day’s puzzle from words of a pair’s own by how long they are', () => {
    expect(isDaysPuzzle('2026-12-20', 8)).toBe(true);
    expect(isDaysPuzzle('2026-12-21', 7)).toBe(true);
    for (const date of ['2026-12-20', '2026-12-21']) {
      expect(isDaysPuzzle(date, EXTRA_LENGTH)).toBe(false);
    }
  });

  it('labels the first test day as test puzzle 1', () => {
    expect(puzzleNumber(TEST_START)).toEqual({ number: 1, test: true });
    expect(puzzleLabel(addDays(TEST_START, 2))).toBe('Test puzzle 3');
    expect(puzzleLabel(addDays(TEST_START, -1))).toBeNull();
  });

  it.runIf(LAUNCH_DATE !== null)('restarts at No. 1 on launch day, and not before', () => {
    const launch = LAUNCH_DATE ?? '';
    expect(puzzleLabel(addDays(launch, -1))).toMatch(/^Test puzzle \d+$/);
    expect(puzzleLabel(launch)).toBe('No. 1');
    expect(puzzleLabel(addDays(launch, 1))).toBe('No. 2');
  });
});

it('alternates who goes first, day by day', () => {
  expect([0, 1, 2, 3].map((n) => firstSeatOn(addDays(TEST_START, n)))).toEqual([1, 2, 1, 2]);
});

describe('awkward dates', () => {
  it('gives every day of a year one puzzle number, across both clock changes', () => {
    const numbers = Array.from({ length: 366 }, (_, i) => puzzleNumber(addDays(TEST_START, i)));
    expect(new Set(numbers.map((n) => `${String(n?.test)} ${String(n?.number)}`)).size).toBe(366);
  });
});
