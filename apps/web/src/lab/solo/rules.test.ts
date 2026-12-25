import { FIRST_SOLO_WORD } from '../../lib/storage';
import { describe, expect, it } from 'vitest';
import {
  bestHints,
  countdown,
  fits,
  nextTarget,
  possibleWords,
  readRiddle,
  readTarget,
  RIDDLES,
  TARGETS,
} from './rules';

describe('down to one', () => {
  it('starts on the sample game’s words', () => {
    expect(TARGETS.slice(0, 2).map((t) => t.word)).toEqual(['dolphin', 'harvest']);
  });

  it('counts down with each hint, and always keeps the word itself', () => {
    const steps = countdown('dolphin', ['send', 'hose', 'nor']);
    const counts = steps.map((s) => s.left.length);
    expect(counts[0]).toBeLessThan(possibleWords(7).length);
    expect(counts).toEqual(counts.toSorted((a, b) => b - a));
    expect(steps.every((s) => s.left.includes('dolphin'))).toBe(true);
  });

  it('keeps a word that isn’t on the everyday list', () => {
    expect(possibleWords(7)).not.toContain('zzyzxes');
    expect(countdown('zzyzxes', ['zoo'])[0]?.left).toContain('zzyzxes');
  });

  it('can be done in one hint for every word', () => {
    for (const { word, best } of TARGETS) {
      expect(best.length).toBeGreaterThan(0);
      // One each is enough here: coloring every hint for every word takes too long.
      expect(countdown(word, best.slice(0, 1))[0]?.left.length).toBe(1);
    }
  });

  it('starts on the word the start screen offers', () => {
    expect(TARGETS[0]).toMatchObject(FIRST_SOLO_WORD);
  });

  it('reads addresses', () => {
    expect(readTarget('/down-to-one')).toBe(TARGETS[0]);
    expect(readTarget('/down-to-one/2')?.word).toBe('harvest');
    for (const bad of ['0', '999', 'x']) {
      expect(readTarget(`/down-to-one/${bad}`)).toBeUndefined();
    }
  });
});

describe('the daily’s words, once they’ve been played', () => {
  const played = ['harvest', 'dolphin'];

  it('come up after every second word', () => {
    const ids = ['1'];
    for (let i = 0; i < 7; i++) ids.push(nextTarget(ids.at(-1) ?? '', played)?.id ?? 'none');
    expect(ids).toEqual(['1', '2', 'day1', '3', '4', 'day2', '5', '6']);
    // A new player, or no connection: straight on.
    expect(nextTarget('2', [])?.id).toBe('3');
    expect(nextTarget(TARGETS.at(-1)?.id ?? '', [])).toBeUndefined();
  });

  it('have an address each, and hints to show at the end', () => {
    const target = readTarget('/down-to-one/day2', played);
    expect(target?.word).toBe('dolphin');
    expect(readTarget('/down-to-one/day3', played)).toBeUndefined();
    const hints = target ? bestHints(target, 3) : [];
    expect(hints).toHaveLength(3);
    for (const hint of hints) expect(countdown('dolphin', [hint])[0]?.left).toEqual(['dolphin']);
  });
});

describe('what fits?', () => {
  it('lists every possible word the colors fit', () => {
    for (const { hint, colors, fits: words } of RIDDLES) {
      expect(possibleWords(7).filter((w) => fits(hint, colors, w))).toEqual(words);
    }
  });

  it('reads addresses', () => {
    expect(readRiddle('/lab/what-fits')).toBe(RIDDLES[0]);
    expect(readRiddle('/lab/what-fits/999')).toBeUndefined();
  });
});
