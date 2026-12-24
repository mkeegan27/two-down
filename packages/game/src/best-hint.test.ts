import { describe, expect, it } from 'vitest';
import { bestHint } from './best-hint';
import { colorWord } from './color';
import type { Turn } from './game';
import type { Seat } from './index';

/** Seat 1 hints at HARVEST, seat 2 at DOLPHIN, as in the sample game. */
function hint(seat: Seat, word: string, secret = seat === 1 ? 'harvest' : 'dolphin'): Turn {
  return { kind: 'hint', seat, word, colors: colorWord(word, secret) };
}

describe('bestHint', () => {
  it('picks the hint that told the most', () => {
    const turns = [hint(1, 'hare'), hint(2, 'hold'), hint(1, 'stove')];
    expect(bestHint(turns)).toEqual({ hint: turns[0], placed: 3, found: 1, steps: 7 });
  });

  it('counts only what earlier hints had not shown', () => {
    // ART already found the T, so STOVE places V and E and finds only the S.
    const turns = [hint(1, 'art'), hint(1, 'stove')];
    expect(bestHint(turns)).toEqual({ hint: turns[1], placed: 2, found: 1, steps: 5 });
  });

  it('keeps each player’s word separate', () => {
    // Both share an H, but it is news to each of them.
    const turns = [hint(1, 'oh'), hint(2, 'hold')];
    expect(bestHint(turns)).toEqual({ hint: turns[1], placed: 2, found: 2, steps: 6 });
  });

  it('gives a tie to the earlier hint', () => {
    const turns = [hint(1, 'has'), hint(2, 'dos')];
    expect(bestHint([hint(2, 'dol'), hint(1, 'har')])?.hint.seat).toBe(2);
    expect(bestHint(turns)?.hint).toBe(turns[0]);
  });

  it('counts a repeated letter once per copy', () => {
    const turns = [hint(1, 'sis', 'success')];
    // S is placed at the front, and a second copy is found.
    expect(bestHint(turns)).toEqual({ hint: turns[0], placed: 1, found: 1, steps: 3 });
    // The same single S, seen again out of place, is not news.
    const again = [hint(1, 'sun', 'sandal'), hint(1, 'bus', 'sandal')];
    expect(bestHint(again)?.hint).toBe(again[0]);
  });

  it('is null when no hint told anything', () => {
    expect(bestHint([])).toBeNull();
    expect(bestHint([hint(1, 'coo'), { kind: 'pass', seat: 2 }])).toBeNull();
  });
});
