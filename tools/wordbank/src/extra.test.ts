import { EXTRA_LENGTH } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { readBank } from './bank.ts';
import { buildExtra, EXTRA_SIZE } from './extra.ts';
import { checkPractice, practiceWords } from './practice.ts';

const bank = readBank();
const extra = buildExtra({ bank, seed: 'test' });

describe('extra games', () => {
  it('fill the pool with sound 6-letter puzzles that never share a word', () => {
    expect(extra.puzzles).toHaveLength(EXTRA_SIZE);
    const words = [...practiceWords(extra)];
    expect(words).toHaveLength(EXTRA_SIZE * 2);
    expect(words.every((w) => w.length === EXTRA_LENGTH)).toBe(true);
    expect(checkPractice(extra, bank, { start: '2027-01-04', puzzles: [] })).toEqual([]);
  });

  it('keep their place when the pool is rebuilt', () => {
    const small = buildExtra({ bank, seed: 'other', size: 20 });
    const grown = buildExtra({ bank, seed: 'test', previous: small });
    expect(grown.puzzles.slice(0, 20)).toEqual(small.puzzles);
    expect(practiceWords(grown).size).toBe(EXTRA_SIZE * 2);
    expect(buildExtra({ bank, seed: 'test', previous: extra })).toEqual(extra);
  });
});
