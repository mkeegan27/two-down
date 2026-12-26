/**
 * Content gate: the committed data is exactly what the scripts build. The real
 * puzzles are encrypted, so the live site's deploy checks those (cli/unlock.ts).
 */
import { readFileSync } from 'node:fs';
import { weekday } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { buildBank, readBank, readReview, serializeBank } from './bank.ts';
import { buildParty, serializeParty } from './party.ts';
import { schedulable } from './schedule.ts';
import { buildSolo, serializeSolo, type SoloData } from './solo.ts';
import { buildSamples, serializeSamples } from './samples.ts';
import { dataPath, readDictionary, readFamiliarity } from './words.ts';

const read = (name: string) => readFileSync(dataPath(name), 'utf8');
const bank = readBank();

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

describe('words players have already seen', () => {
  it('are never real answers: How to play shows DOLPHIN and HARVEST', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    expect(['dolphin', 'harvest'].filter((w) => real.has(w))).toEqual([]);
  });
});

describe('sample puzzles', () => {
  const samples = buildSamples(bank);

  // Also catches the real puzzles being committed here by mistake, without printing them.
  it('are what is committed', () => {
    expect(serializeSamples(samples) === read('puzzles.json')).toBe(true);
  });

  it('use no word a real puzzle can', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    const words = [
      ...samples.schedule.puzzles,
      ...samples.practice.puzzles,
      ...samples.extra.puzzles,
    ].flatMap((p) => p.words.map((w) => w.word));
    expect(words.filter((w) => real.has(w))).toEqual([]);
    expect(new Set(words).size).toBe(words.length);
  });

  it('repeat in whole weeks, with 8 letters on Sundays', () => {
    const { puzzles } = samples.schedule;
    expect(puzzles.length % 7).toBe(0);
    for (const { date, words } of puzzles) {
      expect(words[0].word.length).toBe(weekday(date) === 0 ? 8 : 7);
    }
  });
});

describe('the lab’s solo puzzles', () => {
  it('are what is committed', { timeout: 60_000 }, () => {
    const rebuilt = serializeSolo(buildSolo(bank, readFamiliarity(), readReview().vetoed));
    expect(rebuilt === read('solo.json')).toBe(true);
  });

  it('use no word a real puzzle can', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    const { downToOne, whatFits } = JSON.parse(read('solo.json')) as SoloData;
    const words = [...downToOne.map((t) => t.word), ...whatFits.flatMap((r) => r.fits)];
    expect(words.filter((w) => real.has(w))).toEqual([]);
  });

  it('leave no obvious hint inside a word, unless it’s off limits', () => {
    const { downToOne } = JSON.parse(read('solo.json')) as SoloData;
    const familiarity = readFamiliarity();
    const obvious = [...familiarity.keys()].filter(
      (w) => w.length >= 5 && w.length <= 7 && (familiarity.get(w) ?? 0) >= 3.8,
    );
    for (const { word, offLimits, best } of downToOne) {
      const inside = obvious.filter((w) => w !== word && word.includes(w));
      expect(inside.filter((w) => !offLimits || !w.includes(offLimits))).toEqual([]);
      if (offLimits) expect(best.filter((h) => h.includes(offLimits))).toEqual([]);
    }
  });
});

describe('hint party words', () => {
  const party = buildParty(bank, readFamiliarity());

  it('are what is committed', () => {
    expect(serializeParty(party) === read('party.json')).toBe(true);
  });

  it('use no word a real puzzle can, and robots know them all', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    const robots = new Set(party.robots.split(' '));
    expect(party.secrets.filter((s) => real.has(s.word)).length).toBe(0);
    expect(party.secrets.filter((s) => !robots.has(s.word)).length).toBe(0);
  });
});
