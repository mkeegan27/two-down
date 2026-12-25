import { describe, expect, it } from 'vitest';
import { colorWord } from './color.ts';
import { aheadOf, clears, fits, mergeBests, mergeWords } from './down-to-one.ts';
import { setLexicon } from './lexicon.ts';

const EVERYDAY = ['dolphin', 'holding', 'harvest'];
const LEXICON = setLexicon(['hold', 'thread', 'phone', 'dolphins', 'another', 'art']);
const clear = (hints: string[], offLimits?: string) =>
  clears({ word: 'dolphin', offLimits }, hints, EVERYDAY, LEXICON);

describe('Down to one', () => {
  it('fits a word only when every color matches', () => {
    for (const hint of ['hold', 'thread', 'phone', 'another']) {
      for (const secret of EVERYDAY) {
        for (const other of EVERYDAY) {
          const colors = colorWord(hint, secret);
          expect(fits(hint, colors, other)).toBe(colorWord(hint, other).join() === colors.join());
        }
      }
    }
  });

  it('is cleared by real, fair hints that leave one word', () => {
    expect(clear(['phone'])).toBe(true);
    expect(clear(['art'])).toBe(false); // leaves HOLDING
    expect(clear(['phonx'])).toBe(false);
    expect(clear(['dolphins'])).toBe(false);
    expect(clear(['phone'], 'phone')).toBe(false);
    expect(clear(Array.from({ length: 13 }, () => 'phone'))).toBe(false);
  });

  it('makes one run of bests from two phones', () => {
    const one = [['thread', 'phone'], ['another']];
    const two = [['phone', 'thread'], ['phone'], ['hold']];
    const merged = [['thread', 'phone'], ['another'], ['phone'], ['hold']];
    expect(mergeBests(one, two)).toEqual(merged);
    expect(mergeBests(merged, one)).toEqual(merged);
  });

  it('puts two lists together, and knows what the other is missing', () => {
    const ours = [
      { id: '1', bests: [['hold']] },
      { id: '3', bests: [['another']] },
    ];
    const theirs = [
      { id: '2', bests: [['have']] },
      { id: '1', bests: [['another']] },
    ];
    expect(mergeWords(ours, theirs)).toEqual([
      { id: '1', bests: [['another'], ['hold']] },
      { id: '3', bests: [['another']] },
      { id: '2', bests: [['have']] },
    ]);
    expect(aheadOf(ours, theirs).map((w) => w.id)).toEqual(['1', '3']);
    expect(aheadOf(ours, ours)).toEqual([]);
  });
});
