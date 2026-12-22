import { addDays } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { readBank } from './bank.ts';
import { practiceWords } from './practice.ts';
import { buildVault, checkVault, frozenThrough } from './puzzles.ts';
import { buildSchedule } from './schedule.ts';
import { newKey, open, seal } from './vault.ts';

const bank = readBank();
const start = '2026-12-18';
const today = '2027-01-20';
const first = buildVault({
  bank,
  seed: 'first',
  previous: {
    schedule: buildSchedule({ bank, seed: 'old', start, days: 60, launched: false }),
    retired: [],
  },
  today: start,
});

describe('the encrypted file', () => {
  const key = newKey();

  it('opens with its key to exactly what went in', () => {
    expect(open(seal(first, key), key)).toEqual(first);
  });

  it('stays shut to another key, or once changed', () => {
    const text = seal(first, key);
    expect(() => open(text, newKey())).toThrow(/does not open/);
    const file = JSON.parse(text) as { data: string };
    const flipped = (file.data.startsWith('A') ? 'B' : 'A') + file.data.slice(1);
    expect(() => open(JSON.stringify({ ...file, data: flipped }), key)).toThrow(/does not open/);
  });
});

describe('rebuilding', () => {
  const oldPractice = practiceWords(first.practice);
  const rebuilt = buildVault({
    bank,
    seed: 'second',
    previous: { schedule: first.schedule, retired: [...oldPractice] },
    today,
  });

  it('keeps every past puzzle and the next few days, and reshuffles the rest', () => {
    const until = (p: { date: string }) => p.date <= frozenThrough(today);
    const kept = first.schedule.puzzles.filter(until);
    expect(kept.at(-1)?.date).toBe(addDays(today, 3));
    expect(rebuilt.schedule.puzzles.filter(until)).toEqual(kept);
    const next = kept.length;
    expect(rebuilt.schedule.puzzles.slice(next, next + 7)).not.toEqual(
      first.schedule.puzzles.slice(next, next + 7),
    );
  });

  it('never brings back a replaced practice word', () => {
    const words = [
      ...practiceWords(rebuilt.practice),
      ...rebuilt.schedule.puzzles.flatMap((p) => p.words.map((w) => w.word)),
    ];
    expect(words.filter((w) => oldPractice.has(w))).toEqual([]);
  });

  it('changes nothing when nothing changed', () => {
    expect(buildVault({ bank, seed: 'second', previous: rebuilt, today })).toEqual(rebuilt);
  });

  it('keeps a past puzzle even after its word leaves the bank', () => {
    const played = rebuilt.schedule.puzzles[2]?.words[0].word;
    const smaller = bank.filter((w) => w.word !== played);
    expect(checkVault(rebuilt, smaller, today)).toEqual([]);
    const again = buildVault({ bank: smaller, seed: 'second', previous: rebuilt, today });
    expect(again.schedule.puzzles.slice(0, 30)).toEqual(rebuilt.schedule.puzzles.slice(0, 30));
  });
});
