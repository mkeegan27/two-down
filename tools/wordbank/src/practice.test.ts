import { describe, expect, it } from 'vitest';
import { readBank } from './bank.ts';
import { buildPractice, checkPractice, practiceWords } from './practice.ts';
import { buildSchedule } from './schedule.ts';

const bank = readBank();
const schedule = buildSchedule({
  bank,
  seed: 'test',
  start: '2027-01-04',
  days: 60,
  launched: false,
});

describe('practice pool', () => {
  const practice = buildPractice({ bank, seed: 'test', schedule, size: 12 });

  it('builds the same pool from the same bank and schedule', () => {
    expect(buildPractice({ bank, seed: 'test', schedule, size: 12 })).toEqual(practice);
  });

  it('never uses a scheduled word, and passes its checks', () => {
    expect(practice.puzzles).toHaveLength(12);
    expect(checkPractice(practice, bank, schedule)).toEqual([]);
  });

  it('puts an 8-letter puzzle fourth', () => {
    expect(practice.puzzles.map((p) => p.words[0].word.length).slice(0, 4)).toEqual([7, 7, 7, 8]);
  });

  it('keeps every puzzle it had and only adds after them', () => {
    const grown = buildPractice({ bank, seed: 'test', schedule, previous: practice, size: 16 });
    expect(grown.puzzles.slice(0, 12)).toEqual(practice.puzzles);
    expect(practiceWords(grown).size).toBe(32);
  });

  it('flags a practice word that the schedule also uses', () => {
    const [first] = practice.puzzles;
    const daily = schedule.puzzles[0]?.words[0];
    if (!first || !daily) throw new Error('empty pool or schedule');
    const clashing = { puzzles: [{ words: [daily, first.words[1]] as typeof first.words }] };
    expect(checkPractice(clashing, bank, schedule).join()).toMatch(/also a daily word/);
  });
});
