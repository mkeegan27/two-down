import { describe, expect, it } from 'vitest';
import { addDays } from '@two-down/pair';
import { puzzleFor, type DailyPuzzle } from './schedule.ts';

const start = '2026-12-18';
const puzzles: DailyPuzzle[] = Array.from({ length: 14 }, (_, i) => ({
  date: addDays(start, i),
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ],
}));

describe('puzzleFor', () => {
  it('finds every day, including days long past', () => {
    for (const p of puzzles) expect(puzzleFor({ schedule: { start, puzzles } }, p.date)).toBe(p);
  });

  it('has nothing before the first day or after the last', () => {
    const list = { schedule: { start, puzzles } };
    expect(puzzleFor(list, addDays(start, -1))).toBeUndefined();
    expect(puzzleFor(list, addDays(start, 14))).toBeUndefined();
  });

  it('repeats the samples in both directions, under the date asked for', () => {
    const list = { sample: true, schedule: { start, puzzles } };
    for (const days of [-1, 14, 1000]) {
      expect(puzzleFor(list, addDays(start, days))?.date).toBe(addDays(start, days));
    }
  });
});
