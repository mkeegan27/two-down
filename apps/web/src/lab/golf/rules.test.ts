import { describe, expect, it } from 'vitest';
import { attempt, bestOf, HOLES, isIn, readAddress, scoreName } from './rules';

const [dolphin] = HOLES;
if (!dolphin) throw new Error('No words to play');

describe('hint golf', () => {
  it('starts on the sample game’s words', () => {
    expect(HOLES.slice(0, 2).map((h) => h.word)).toEqual(['dolphin', 'harvest']);
  });

  it('says which other words a hint fits, and when there are none', () => {
    const hose = attempt(dolphin, 'hose');
    expect(hose.colors).toEqual(['yellow', 'green', 'grey', 'grey']);
    expect(hose.others).not.toContain('dolphin');
    expect(isIn(hose)).toBe(false);
    expect(isIn(attempt(dolphin, 'hold'))).toBe(true);
  });

  it('keeps the shortest hint that works, the first one on a tie', () => {
    const tried = ['shoe', 'polish', 'hold', 'held'].map((w) => attempt(dolphin, w));
    expect(bestOf(tried)?.word).toBe('hold');
    expect(bestOf(tried.slice(0, 1))).toBeUndefined();
  });

  it('scores letters against par', () => {
    expect([3, 4, 6].map((n) => scoreName(n, 4))).toEqual(['1 under par', 'Par', '2 over par']);
  });

  it('has a par every word can make', () => {
    for (const hole of HOLES) {
      expect(hole.best.length).toBeGreaterThan(0);
      expect(hole.best.every((w) => w.length === hole.par && isIn(attempt(hole, w)))).toBe(true);
    }
  });

  it('reads addresses, and turns down hints the tiles can’t spell', () => {
    expect(readAddress('/lab/golf')).toEqual({ hole: dolphin, hint: null });
    expect(readAddress('/lab/golf/2')?.hole.word).toBe('harvest');
    expect(readAddress('/lab/golf/1/hold')).toEqual({ hole: dolphin, hint: 'hold' });
    for (const bad of ['0', '999', 'x', '1/ho', '1/zebra', '1/dolphins', '1/hood']) {
      expect(readAddress(`/lab/golf/${bad}`)).toBeNull();
    }
  });
});
