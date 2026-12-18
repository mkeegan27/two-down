import { describe, expect, it } from 'vitest';
import { addLetter, draftWord, removeLast, usedSlots, type Draft } from './compose';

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
