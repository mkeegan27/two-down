import { describe, expect, it } from 'vitest';
import { commonHintWords } from './bank.ts';
import { chooseDecoys, rankDecoySets } from './decoys.ts';
import { readFamiliarity } from './words.ts';

const common = commonHintWords(readFamiliarity());

describe('decoys', () => {
  it('matches the Python prototype for DOLPHIN', () => {
    const top = rankDecoySets('dolphin', common).sets.slice(0, 5);
    expect(top.map((s) => [s.decoys, s.score20 / 20])).toEqual([
      ['acgt', 105.05],
      ['erst', 101.35],
      ['aegt', 100.7],
      ['acem', 98.65],
      ['acer', 95],
    ]);
    expect(top[1]?.greens).toEqual([44, 158, 57, 28, 5, 5, 3]);
  });

  it('never gives HARVEST a D, which would spell HARDEST', () => {
    const { sets } = rankDecoySets('harvest', common);
    expect(sets.length).toBeGreaterThan(0);
    expect(sets.some((s) => s.decoys.includes('d'))).toBe(false);
  });

  it('never uses J, Q, X or Z, or a letter already in the word', () => {
    for (const s of rankDecoySets('harvest', common).sets)
      expect(s.decoys).not.toMatch(/[jqxzharvest]/);
  });

  it('leaves at least 3 vowels in every hand', () => {
    for (const s of rankDecoySets('rhythms', common).sets) {
      expect(('rhythms' + s.decoys).replace(/[^aeiou]/g, '').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('reports a giveaway the word spells by itself', () => {
    expect(chooseDecoys('chicken', common)?.inherentGiveaways).toContain('chick');
  });

  it('gives the same word the same decoys every time', () => {
    expect(chooseDecoys('harvest', common)).toEqual(chooseDecoys('harvest', common));
  });
});
