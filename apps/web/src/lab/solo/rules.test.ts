import { describe, expect, it } from 'vitest';
import { countdown, fits, POSSIBLE, readRiddle, readTarget, RIDDLES, TARGETS } from './rules';

describe('down to one', () => {
  it('starts on the sample game’s words', () => {
    expect(TARGETS.slice(0, 2).map((t) => t.word)).toEqual(['dolphin', 'harvest']);
  });

  it('counts down with each hint, and always keeps the word itself', () => {
    const steps = countdown('dolphin', ['send', 'hose', 'nor']);
    const counts = steps.map((s) => s.left.length);
    expect(counts[0]).toBeLessThan(POSSIBLE.length);
    expect(counts).toEqual(counts.toSorted((a, b) => b - a));
    expect(steps.every((s) => s.left.includes('dolphin'))).toBe(true);
  });

  it('can be done in one hint for every word, with no letter in the right spot', () => {
    for (const { word, best } of TARGETS) {
      expect(best.length).toBeGreaterThan(0);
      const firsts = best.map((hint) => countdown(word, [hint])[0]);
      expect(firsts.every((s) => s?.left.length === 1 && !s.colors.includes('green'))).toBe(true);
    }
  });

  it('reads addresses, and turns down hints that break the rules', () => {
    expect(readTarget('/lab/down-to-one')).toEqual({ target: TARGETS[0], hints: [] });
    expect(readTarget('/lab/down-to-one/2')?.target.word).toBe('harvest');
    expect(readTarget('/lab/down-to-one/1/hose-nor')?.hints).toEqual(['hose', 'nor']);
    for (const bad of ['0', '999', 'x', '1/ho', '1/dolphins', '1/hose-', '1/h%20se']) {
      expect(readTarget(`/lab/down-to-one/${bad}`)).toBeNull();
    }
  });
});

describe('what fits?', () => {
  it('lists every possible word the colors fit', () => {
    for (const { hint, colors, fits: words } of RIDDLES) {
      expect(POSSIBLE.filter((w) => fits(hint, colors, w))).toEqual(words);
    }
  });

  it('reads addresses', () => {
    expect(readRiddle('/lab/what-fits')).toBe(RIDDLES[0]);
    expect(readRiddle('/lab/what-fits/999')).toBeUndefined();
  });
});
