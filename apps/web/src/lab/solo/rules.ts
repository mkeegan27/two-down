/**
 * Two word games for one player, built on the colors of a hint.
 *
 * **Down to one:** you see a word. Every hint you give for it rules out the
 * everyday words its colors don't fit. Get down to one possible word in as few
 * hints as you can. A hint can be any length, but none of its letters can be in
 * the right spot, or a long one would often do it alone.
 *
 * **What fits?** You get a hint and its colors, and find every word they fit.
 *
 * `data/solo.json` holds the puzzles, and `tools/wordbank/src/solo.ts` makes them.
 */

import { colorWord, type TileColor } from '@two-down/game';
import data from '../../../../../data/solo.json';

/** The longest hint there's room for: as long as a full rack in the daily. */
export const LONGEST_HINT = 11;
export const SHORTEST_HINT = 3;

/** Every word that's possible before the first hint, most familiar first. */
export const POSSIBLE: readonly string[] = data.everyday;

/** Whether `hint` would get these colors if the word were `word`. */
export function fits(hint: string, colors: readonly TileColor[], word: string): boolean {
  return colorWord(hint, word).join() === colors.join();
}

// Down to one.

export interface Target {
  /** From 1, and part of the address. */
  number: number;
  word: string;
  /** The most familiar hints that get down to one alone, with no letter in the right spot. */
  best: readonly string[];
}

export const TARGETS: readonly Target[] = data.downToOne.map((t, i) => ({ number: i + 1, ...t }));

export interface Step {
  hint: string;
  colors: TileColor[];
  /** The words still possible after this hint and the ones before it. */
  left: readonly string[];
}

/** What each hint in turn leaves possible. */
export function countdown(word: string, hints: readonly string[]): Step[] {
  let left = POSSIBLE;
  return hints.map((hint) => {
    const colors = colorWord(hint, word);
    left = left.filter((w) => fits(hint, colors, w));
    return { hint, colors, left };
  });
}

/** What a Down to one address asks for: a word to play, or a friend's hints to guess it from. */
export function readTarget(pathname: string): { target: Target; hints: string[] } | null {
  const [, , , number = '1', sent = ''] = pathname.split('/');
  const target = TARGETS[Number(number) - 1];
  if (!target) return null;
  const hints = sent ? sent.split('-') : [];
  // A link can be edited, so it's held to the same rules as the hints.
  const sound = new RegExp(`^[a-z]{${SHORTEST_HINT},${LONGEST_HINT}}$`);
  const fair = (h: string) => sound.test(h) && !h.includes(target.word);
  return hints.length <= 12 && hints.every(fair) ? { target, hints } : null;
}

export const targetAddress = (number: number) => `/lab/down-to-one/${number}`;
export const hintsAddress = (number: number, hints: readonly string[]) =>
  `${targetAddress(number)}/${hints.join('-')}`;

// What fits?

export interface Riddle {
  number: number;
  hint: string;
  colors: readonly TileColor[];
  /** Every everyday word the colors fit. */
  fits: readonly string[];
}

export const RIDDLES: readonly Riddle[] = data.whatFits.map((r, i) => ({
  number: i + 1,
  ...r,
  colors: r.colors as TileColor[],
}));

export const riddleAddress = (number: number) => `/lab/what-fits/${number}`;
export function readRiddle(pathname: string): Riddle | undefined {
  return RIDDLES[Number(pathname.split('/')[3] ?? '1') - 1];
}
