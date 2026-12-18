/** Reading the committed word data, and the filters that shape the secret-word bank. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The repo's `data/` folder. */
export const DATA_DIR = fileURLToPath(new URL('../../../data/', import.meta.url));
export const dataPath = (name: string) => DATA_DIR + name;

/** The play dictionary: every legal hint word, lowercase, one per line. */
export function readDictionary(): string[] {
  return readFileSync(dataPath('dictionary.txt'), 'utf8').split('\n').filter(Boolean);
}

/** Familiarity (wordfreq Zipf, 0 to about 8) for every dictionary word at Zipf 3.0 or above. */
export function readFamiliarity(): Map<string, number> {
  const map = new Map<string, number>();
  for (const line of readFileSync(dataPath('familiarity.tsv'), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [word, zipf] = line.split('\t');
    if (word && zipf) map.set(word, Number(zipf));
  }
  return map;
}

/** A word people know: the floor for secret words. */
export const FAMILIAR_ZIPF = 3.5;
/** A word common enough to count as a hint a player would think of, when scoring decoys. */
export const COMMON_ZIPF = 3.0;

/**
 * True when the word is a simple inflection of another dictionary word: a plural
 * or third person (-s, -es, -ies), a past tense (-ed, -ied), a participle
 * (-ing), an adverb (-ly, -ily) or a superlative in -iest. Wordle keeps these
 * out of its answers, and so do we. Endings that also make ordinary words
 * (-er in CARRIER, -est in EARNEST) are left to hand review.
 */
export function isInflected(word: string, dictionary: ReadonlySet<string>): boolean {
  const has = (stem: string) => stem.length > 1 && dictionary.has(stem);
  const cut = (n: number) => word.slice(0, -n);

  if (word.endsWith('s') && (has(cut(1)) || (word.endsWith('es') && has(cut(2))))) return true;
  if (word.endsWith('ed') && (has(cut(2)) || has(cut(1)) || has(cut(3)))) return true;
  if (word.endsWith('ing') && (has(cut(3)) || has(cut(3) + 'e') || has(cut(4)))) return true;
  if (word.endsWith('ly') && has(cut(2))) return true;
  // Y turns to I: STORY to STORIES, STUDY to STUDIED, HAPPY to HAPPILY and HAPPIEST.
  for (const ending of ['ies', 'ied', 'ily', 'iest']) {
    if (word.endsWith(ending) && has(cut(ending.length) + 'y')) return true;
  }
  return false;
}

export const VOWELS = new Set('aeiou');

export function countVowels(letters: string): number {
  let n = 0;
  for (const ch of letters) if (VOWELS.has(ch)) n++;
  return n;
}
