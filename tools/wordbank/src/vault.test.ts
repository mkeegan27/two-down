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
  launch: null,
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
    launch: null,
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
    expect(buildVault({ bank, seed: 'second', previous: rebuilt, today, launch: null })).toEqual(
      rebuilt,
    );
  });

  it('keeps a past puzzle even after its word leaves the bank', () => {
    const played = rebuilt.schedule.puzzles[2]?.words[0].word;
    const smaller = bank.filter((w) => w.word !== played);
    expect(checkVault(rebuilt, smaller, today)).toEqual([]);
    const again = buildVault({
      bank: smaller,
      seed: 'second',
      previous: rebuilt,
      today,
      launch: null,
    });
    expect(again.schedule.puzzles.slice(0, 30)).toEqual(rebuilt.schedule.puzzles.slice(0, 30));
  });
});

describe('launching with a reviewed bank', () => {
  const launch = '2027-01-24'; // the first day a rebuild on `today` can change
  // Review cuts a daily word still to come, a practice word and an extra word, and approves the rest.
  const cut = new Set([
    first.schedule.puzzles.at(-1)?.words[0].word,
    first.practice.puzzles[1]?.words[0].word,
    first.extra?.puzzles[1]?.words[1].word,
  ]);
  const reviewed = bank.filter((w) => !cut.has(w.word)).map((w) => ({ ...w, approved: true }));
  const build = (words: typeof bank) =>
    buildVault({ bank: words, seed: first.seed, previous: first, today, launch });
  const launched = build(reviewed);

  it('keeps every test puzzle, and drops the cut words from everything after', () => {
    const before = (p: { date: string }) => p.date < launch;
    expect(launched.schedule.puzzles.filter(before)).toEqual(first.schedule.puzzles.filter(before));
    const words = [
      ...launched.schedule.puzzles.filter((p) => !before(p)).flatMap((p) => p.words),
      ...launched.practice.puzzles.flatMap((p) => p.words),
      ...(launched.extra?.puzzles ?? []).flatMap((p) => p.words),
    ];
    expect(words.filter(({ word }) => cut.has(word))).toEqual([]);
    expect(checkVault(launched, reviewed, today)).toEqual([]);
  });

  it('replaces a pool puzzle in its place, and leaves the others where they were', () => {
    for (const pool of ['practice', 'extra'] as const) {
      const old = first[pool]?.puzzles ?? [];
      const now = launched[pool]?.puzzles ?? [];
      expect(now).toHaveLength(old.length);
      expect(now.flatMap((p, i) => (p.words[0].word === old[i]?.words[0].word ? [] : [i]))).toEqual(
        [1],
      );
    }
    // The word that shared a replaced puzzle may have been seen, so it's set aside too.
    expect(launched.retired).toHaveLength(4);
  });

  it('schedules only approved words', () => {
    const some = reviewed.map((w, i) => ({ ...w, approved: i % 5 !== 0 }));
    const approved = new Set(some.filter((w) => w.approved).map((w) => w.word));
    const { puzzles } = build(some).schedule;
    const fresh = puzzles.filter((p) => p.date >= launch).flatMap((p) => p.words);
    expect(fresh.filter(({ word }) => !approved.has(word))).toEqual([]);
  });

  it('ends the year early when too few words are approved, but not too early', () => {
    const share = (n: number) => reviewed.map((w, i) => ({ ...w, approved: i % n === 0 }));
    const last = build(share(2)).schedule.puzzles.at(-1)?.date ?? '';
    expect(last > addDays(launch, 119)).toBe(true);
    expect(last < addDays(launch, 365)).toBe(true);
    expect(() => build(share(8))).toThrow(/Approve more words/);
  });
});
