import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sortedLexicon } from './lexicon';

const text = readFileSync(new URL('../../../data/dictionary.txt', import.meta.url), 'utf8');
const words = text.split('\n').filter(Boolean);

describe('sortedLexicon', () => {
  it('needs the dictionary sorted by code unit', () => {
    const sorted = [...words].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(words).toEqual(sorted);
  });

  it('finds every dictionary word, first and last included', () => {
    const lexicon = sortedLexicon(text);
    expect(words.filter((w) => !lexicon.isWord(w))).toEqual([]);
  });

  it('rejects words that are not in it', () => {
    const lexicon = sortedLexicon(text);
    for (const w of ['', 'a', 'zzzzzz', 'harvestt', 'aaa', 'stove\nhold', 'Stove']) {
      expect(lexicon.isWord(w), w).toBe(false);
    }
  });

  it('works on tiny lists with and without a final newline', () => {
    for (const list of ['b\nd\nf', 'b\nd\nf\n', 'd']) {
      const lexicon = sortedLexicon(list);
      expect(['a', 'c', 'e', 'g'].some((w) => lexicon.isWord(w))).toBe(false);
      expect(lexicon.isWord('d')).toBe(true);
    }
    expect(sortedLexicon('').isWord('a')).toBe(false);
  });
});
