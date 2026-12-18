import { describe, expect, it } from 'vitest';
import { addLetter, draftWord, removeLast, shuffleOrder, usedSlots, type Draft } from './compose';

const hand = ['a', 'a', 'e', 'h', 'r'];

function spell(word: string): Draft {
  let draft: Draft = [];
  for (const letter of word) {
    const next = addLetter(hand, draft, letter);
    if (!next) throw new Error(`no ${letter}`);
    draft = next;
  }
  return draft;
}

describe('building a hint', () => {
  it('spells a word from the hand', () => {
    expect(draftWord(spell('hare'))).toBe('hare');
    expect(usedSlots(hand, spell('hare'))).toEqual([true, false, true, true, true]);
  });

  it('uses each tile once per word', () => {
    expect(addLetter(hand, spell('aa'), 'a')).toBeNull();
    expect(addLetter(hand, [], 'z')).toBeNull();
  });

  it('takes a repeated letter from the tile that was tapped', () => {
    const tapped = addLetter(hand, [], 'a', 1) ?? [];
    expect(usedSlots(hand, tapped)).toEqual([false, true, false, false, false]);
    // The tapped tile is already used: the next free A instead.
    const again = addLetter(hand, tapped, 'a', 1) ?? [];
    expect(usedSlots(hand, again)).toEqual([true, true, false, false, false]);
  });

  it('takes letters back from the end', () => {
    expect(draftWord(removeLast(spell('hare')))).toBe('har');
    expect(removeLast([])).toEqual([]);
  });
});

describe('shuffling the hand', () => {
  const seven = ['b', 'c', 'n', 'o', 'h', 'a', 'r'];
  const start = seven.map((_, i) => i);

  it('keeps every tile, each once', () => {
    const next = shuffleOrder(seven, start);
    expect([...next].sort((a, b) => a - b)).toEqual(start);
  });

  it('always lays the tiles out differently', () => {
    for (let n = 0; n < 200; n++) {
      const next = shuffleOrder(seven, start);
      expect(next.map((i) => seven[i]).join('')).not.toBe('bcnohar');
    }
  });

  it('counts two of a letter trading places as no change', () => {
    // Swaps only the two A's, then any change: the first doesn't count.
    const rolls = [0.99, 0.99, 0.99, 0.2, 0.5, 0.5, 0.5, 0.5];
    let n = 0;
    const next = shuffleOrder(hand, [0, 1, 2, 3, 4], () => rolls[n++] ?? 0.5);
    expect(n).toBeGreaterThan(4);
    expect(next.map((i) => hand[i]).join('')).not.toBe('aaehr');
  });

  it('gives up on a hand that reads the same however it lies', () => {
    expect(shuffleOrder(['e', 'e'], [0, 1])).toHaveLength(2);
  });
});
