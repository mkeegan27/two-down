import { addDays } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { readBank } from './bank.ts';
import { buildSchedule, checkSchedule, rankDifficulty, schedulable } from './schedule.ts';

const bank = readBank();
const build = (start: string, days: number) =>
  buildSchedule({ bank, seed: 'test', start, days, launched: false });

describe('scheduler', () => {
  it('builds the same schedule from the same bank', () => {
    expect(build('2027-01-04', 28)).toEqual(build('2027-01-04', 28));
  });

  it('makes Monday easier than Saturday', () => {
    const difficulty = rankDifficulty(schedulable(bank, false));
    const week = build('2027-01-04', 6).puzzles; // Monday to Saturday
    const avg = (i: number) =>
      (week[i]?.words ?? []).reduce((sum, { word }) => sum + (difficulty.get(word) ?? 0), 0) / 2;
    expect(avg(0)).toBeLessThan(avg(5));
  });

  it('orders the same bank another way under another seed', () => {
    const other = buildSchedule({
      bank,
      seed: 'other',
      start: '2027-01-04',
      days: 28,
      launched: false,
    });
    const same = other.puzzles.filter(
      (p, i) => p.words[0].word === build('2027-01-04', 28).puzzles[i]?.words[0].word,
    );
    expect(same.length).toBeLessThan(3);
  });

  it('keeps frozen puzzles, and never reuses their words', () => {
    const before = build('2027-01-04', 30);
    const dropped = before.puzzles[20]?.words[0].word;
    const bankMinusOne = bank.filter((w) => w.word !== dropped);
    const after = buildSchedule({
      bank: bankMinusOne.map((w) => ({ ...w, approved: true })),
      seed: 'other',
      start: '2027-01-04',
      days: 30,
      launched: true,
      previous: before,
      frozenThrough: addDays('2027-01-04', 9),
    });
    expect(after.puzzles.slice(0, 10)).toEqual(before.puzzles.slice(0, 10));
    expect(checkSchedule(after, bankMinusOne)).toEqual([]);
  });

  it('only schedules approved words after launch', () => {
    const unreviewed = bank.map((w) => ({ ...w, approved: false }));
    expect(() =>
      buildSchedule({
        bank: unreviewed,
        seed: 'test',
        start: '2027-01-04',
        days: 1,
        launched: true,
      }),
    ).toThrow(/Approve more words/);
  });

  it('never schedules a word set aside for practice', () => {
    const before = build('2027-01-04', 14);
    const reserved = new Set(before.puzzles.slice(5).flatMap((p) => p.words.map((w) => w.word)));
    const after = buildSchedule({
      bank,
      seed: 'test',
      start: '2027-01-04',
      days: 14,
      launched: false,
      reserved,
    });
    // Days before the first set-aside word was picked don't change.
    expect(after.puzzles.slice(0, 5)).toEqual(before.puzzles.slice(0, 5));
    expect(checkSchedule(after, bank, reserved)).toEqual([]);
    expect(checkSchedule(before, bank, reserved)).not.toEqual([]);
  });
});
