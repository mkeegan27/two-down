/**
 * Content gate: the committed data is exactly what the scripts build, and
 * every scheduled puzzle passes its checks. Fails the build otherwise.
 */
import { readFileSync } from 'node:fs';
import { LAUNCH_DATE, puzzleNumber, scheduleStart } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { buildBank, readBank, readReview, serializeBank } from './bank.ts';
import { buildPractice, checkPractice, practiceWords, type Practice } from './practice.ts';
import { buildSchedule, checkSchedule, serializeSchedule, type Schedule } from './schedule.ts';
import { countVowels, dataPath, readDictionary, readFamiliarity } from './words.ts';

const read = (name: string) => readFileSync(dataPath(name), 'utf8');
const bank = readBank();
const schedule = JSON.parse(read('schedule.json')) as Schedule;
const practice = JSON.parse(read('practice.json')) as Practice;
const reserved = practiceWords(practice);

describe('committed data', () => {
  it('rebuilds the bank byte for byte', { timeout: 180_000 }, () => {
    const rebuilt = buildBank(readDictionary(), readFamiliarity(), readReview());
    expect(serializeBank(rebuilt) === read('bank.json')).toBe(true);
  });

  it('keeps blocked words out of the play dictionary', () => {
    const blocked = readFileSync(new URL('../blocklist.txt', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line && !line.startsWith('#'));
    const dictionary = new Set(readDictionary());
    expect(blocked.filter((w) => dictionary.has(w))).toEqual([]);
  });

  it('keeps vetoed words out of the bank', () => {
    const inBank = new Set(bank.map((w) => w.word));
    expect(readReview().vetoed.filter((w) => inBank.has(w))).toEqual([]);
  });
});

describe('schedule', () => {
  it('starts on the schedule start and covers a year', () => {
    expect(schedule.start).toBe(scheduleStart());
    expect(schedule.puzzles.length).toBeGreaterThanOrEqual(365);
  });

  it('passes every puzzle check', () => {
    expect(checkSchedule(schedule, bank, reserved)).toEqual([]);
  });

  it('gives every hand at least 3 vowels', () => {
    for (const { words } of schedule.puzzles) {
      for (const { word, decoys } of words)
        expect(countVowels(word + decoys)).toBeGreaterThanOrEqual(3);
    }
  });

  it('numbers its first puzzle 1', () => {
    expect(puzzleNumber(schedule.start)).toEqual({ number: 1, test: LAUNCH_DATE === null });
  });

  // Before launch the whole schedule is rebuilt freely; after launch, past puzzles are frozen.
  it.runIf(LAUNCH_DATE === null)('is exactly what the scheduler builds', () => {
    const rebuilt = buildSchedule({
      bank,
      start: schedule.start,
      days: schedule.puzzles.length,
      launched: false,
      reserved,
    });
    expect(serializeSchedule(rebuilt) === read('schedule.json')).toBe(true);
  });
});

describe('practice pool', () => {
  it('passes every check, and shares no word with the schedule', () => {
    expect(checkPractice(practice, bank, schedule)).toEqual([]);
    expect(practice.puzzles.length).toBeGreaterThan(0);
  });

  it('is complete: building it again adds nothing', () => {
    const rebuilt = buildPractice({ bank, schedule, previous: practice });
    expect(rebuilt.puzzles.length).toBe(practice.puzzles.length);
  });
});
