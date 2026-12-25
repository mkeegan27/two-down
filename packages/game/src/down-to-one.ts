/**
 * The rules of Down to one, the solo game, shared by the phone it's played on
 * and the server, which checks the scores it keeps.
 *
 * You see a word. Each hint you give for it rules out the everyday words its
 * colors don't fit, until the word is the only one left.
 */

import { colorWord, type TileColor } from './color.ts';
import type { Lexicon } from './game.ts';

/** The longest hint there's room for: as long as a full rack in the daily. */
export const LONGEST_SOLO_HINT = 11;
export const SHORTEST_SOLO_HINT = 3;
/** More than anyone needs, and few enough to check. */
export const MOST_SOLO_HINTS = 12;

/** The hints that cleared a word. */
export type SoloHints = readonly string[];

/** A word cleared in Down to one. */
export interface SoloWord {
  /** Which word it is: "3", or "day3" for the daily's third. */
  id: string;
  word: string;
  /** Each best in turn, as the hints that did it. The last one stands. */
  bests: readonly SoloHints[];
}

/** Whether `hint` would get these colors if the word were `word`. */
export function fits(hint: string, colors: readonly TileColor[], word: string): boolean {
  // Most words miss a green or have one too many, which is quick to see.
  for (let i = 0; i < hint.length; i++) {
    if ((hint[i] === word[i]) !== (colors[i] === 'green')) return false;
  }
  return colorWord(hint, word).every((color, i) => color === colors[i]);
}

/** Whether hints keep to the rules, leaving out if they're real words. */
export function fairHints(
  { word, offLimits = word }: { word: string; offLimits?: string | undefined },
  hints: SoloHints,
): boolean {
  const sound = new RegExp(`^[a-z]{${SHORTEST_SOLO_HINT},${LONGEST_SOLO_HINT}}$`);
  return (
    hints.length <= MOST_SOLO_HINTS &&
    hints.every((h) => sound.test(h) && !h.includes(word) && !h.includes(offLimits))
  );
}

/** Whether hints are fair, real words that leave `word` as the only one of `everyday` they fit. */
export function clears(
  target: { word: string; offLimits?: string | undefined },
  hints: SoloHints,
  everyday: readonly string[],
  lexicon: Lexicon,
): boolean {
  if (!fairHints(target, hints) || !hints.every((h) => lexicon.isWord(h))) return false;
  const { word } = target;
  const clues = hints.map((hint) => ({ hint, colors: colorWord(hint, word) }));
  return !everyday.some(
    (other) => other !== word && clues.every(({ hint, colors }) => fits(hint, colors, other)),
  );
}

export const soloLetters = (hints: SoloHints) => hints.join('').length;

/** Fewer hints is better, and then fewer letters. */
export function beats(hints: SoloHints, best: SoloHints): boolean {
  if (hints.length !== best.length) return hints.length < best.length;
  return soloLetters(hints) < soloLetters(best);
}

/** Two phones' bests for one word as a single run, each better than the last. For a tie, `ours` stands. */
export function mergeBests(ours: readonly SoloHints[], theirs: readonly SoloHints[]): SoloHints[] {
  const merged: SoloHints[] = [];
  const worstFirst = [...ours, ...theirs].sort((a, b) => (beats(a, b) ? 1 : beats(b, a) ? -1 : 0));
  for (const hints of worstFirst) {
    const last = merged.at(-1);
    if (!last || beats(hints, last)) merged.push(hints);
  }
  return merged;
}

/** Two lists of cleared words as one: ours in their order, then any that are only in theirs. */
export function mergeWords<T extends Pick<SoloWord, 'id' | 'bests'>>(
  ours: readonly T[],
  theirs: readonly T[],
): T[] {
  const more = new Map(theirs.map((w) => [w.id, w]));
  const merged = ours.map((w) => {
    const other = more.get(w.id);
    more.delete(w.id);
    return other ? { ...w, bests: mergeBests(w.bests, other.bests) } : w;
  });
  return [...merged, ...more.values()];
}

/** Which of our words the other list hasn't got, or has only with a worse best. */
export function aheadOf<T extends Pick<SoloWord, 'id' | 'bests'>>(
  ours: readonly T[],
  theirs: readonly T[],
): T[] {
  const kept = new Map(theirs.map((w) => [w.id, w.bests.at(-1)]));
  return ours.filter(({ id, bests }) => {
    const best = bests.at(-1);
    const theirBest = kept.get(id);
    return best !== undefined && (!theirBest || beats(best, theirBest));
  });
}
