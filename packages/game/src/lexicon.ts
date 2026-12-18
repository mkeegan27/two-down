/**
 * Word lookup over the play dictionary without building anything first.
 *
 * The dictionary is about 173,000 words. Splitting it into a Set costs tens of
 * milliseconds of CPU on every Worker cold start, so instead this searches the
 * sorted text in place: about 17 string comparisons a lookup, nothing up front.
 */

import type { Lexicon } from './game.ts';

/**
 * A lexicon over `text`: one lowercase word per line, sorted by code unit
 * (`LC_ALL=C sort`), as `data/dictionary.txt` is.
 */
export function sortedLexicon(text: string): Lexicon {
  return {
    isWord(word) {
      if (word === '' || word.includes('\n')) return false;
      // `lo` and `hi` always sit on line starts, so the window is whole lines.
      let lo = 0;
      let hi = text.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        const start = text.lastIndexOf('\n', mid - 1) + 1;
        const newline = text.indexOf('\n', start);
        const end = newline < 0 ? text.length : newline;
        const line = text.slice(start, end);
        if (line === word) return true;
        if (line < word) lo = end + 1;
        else hi = start;
      }
      return false;
    },
  };
}

/** A lexicon over a list of words, for tests and small word sets. */
export function setLexicon(words: Iterable<string>): Lexicon {
  const set = new Set(words);
  return { isWord: (word) => set.has(word) };
}
