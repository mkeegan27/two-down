import { describe, expect, it } from 'vitest';
import {
  LAUNCH_DATE,
  TEST_START,
  addDays,
  daysBetween,
  puzzleLabel,
  puzzleNumber,
  wordLengthOn,
} from './calendar.ts';

describe('calendar', () => {
  it('counts days across a year boundary', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(addDays('2026-12-18', 14)).toBe('2027-01-01');
  });

  it('rejects dates that are not real', () => {
    expect(() => daysBetween('2026-02-30', '2026-03-01')).toThrow(RangeError);
    expect(() => daysBetween('Dec 18', '2026-03-01')).toThrow(RangeError);
  });

  it('makes Sunday the 8-letter day', () => {
    expect(wordLengthOn('2026-12-20')).toBe(8); // a Sunday
    expect(wordLengthOn('2026-12-21')).toBe(7);
  });

  it('labels the first test day as test puzzle 1', () => {
    expect(puzzleNumber(TEST_START)).toEqual({ number: 1, test: true });
    expect(puzzleLabel(addDays(TEST_START, 2))).toBe('Test puzzle 3');
    expect(puzzleLabel(addDays(TEST_START, -1))).toBeNull();
  });

  it.runIf(LAUNCH_DATE !== null)('restarts at No. 1 on launch day', () => {
    expect(puzzleLabel(LAUNCH_DATE ?? '')).toBe('No. 1');
  });
});

describe('awkward dates', () => {
  it('knows leap days, and refuses ones that are not', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(() => addDays('2027-02-29', 1)).toThrow(RangeError);
  });

  it('gives every day of a year one puzzle number, across both clock changes', () => {
    const numbers = Array.from({ length: 366 }, (_, i) => puzzleNumber(addDays(TEST_START, i)));
    expect(new Set(numbers.map((n) => `${String(n?.test)} ${String(n?.number)}`)).size).toBe(366);
  });
});
