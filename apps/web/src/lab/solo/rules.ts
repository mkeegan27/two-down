/**
 * Two word games for one player, built on the colors of a hint.
 *
 * **Down to one:** you see a word. Every hint you give for it rules out the
 * everyday words its colors don't fit. Get down to one possible word in as few
 * hints as you can. A good first hint often does it alone.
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

/** Every word of a length that's possible before the first hint, most familiar first. */
export function possibleWords(length: number): readonly string[] {
  return (data.everyday as Record<string, string[]>)[length] ?? [];
}

/** Whether `hint` would get these colors if the word were `word`. */
export function fits(hint: string, colors: readonly TileColor[], word: string): boolean {
  return colorWord(hint, word).join() === colors.join();
}

// Down to one.

export interface Target {
  /** Part of the address: "3" for the third word kept for this game, "day3" for the daily's third. */
  id: string;
  word: string;
  /** An obvious hint, which no hint may have in it. */
  offLimits?: string;
  /** Familiar hints that get down to one alone. */
  best: readonly string[];
  /** How many letters the shortest familiar one has. Not known for the daily's words. */
  fewest?: number;
}

/** The words kept for this game. The daily's come in between once they've been played. */
export const TARGETS: readonly Target[] = data.downToOne.map((t, i) => ({ id: `${i + 1}`, ...t }));
/** How many of them come before each of the daily's. */
const PER_DAILY = 2;
const DAILY = 'day';

/** The daily's word number `n`, from 1, if it has been played. `played` is in the order they were. */
function dailyTarget(played: readonly string[], n: number): Target | undefined {
  const word = played[n - 1];
  return word === undefined ? undefined : { id: `${DAILY}${n}`, word, best: [] };
}

/** The word after `id`. Both lists only ever grow at the end, so an address always means one word. */
export function nextTarget(id: string, played: readonly string[]): Target | undefined {
  if (id.startsWith(DAILY)) return TARGETS[Number(id.slice(DAILY.length)) * PER_DAILY];
  const number = Number(id);
  const daily = number % PER_DAILY === 0 ? dailyTarget(played, number / PER_DAILY) : undefined;
  return daily ?? TARGETS[number];
}

const EXAMPLES = new Set(TARGETS.flatMap((t) => t.best));
/** Up to `most` hints that get down to one alone. The daily's words don't come with any. */
export function bestHints({ word, best }: Target, most: number): readonly string[] {
  if (best.length > 0) return best.slice(0, most);
  const words = possibleWords(word.length);
  const found: string[] = [];
  for (const hint of EXAMPLES) {
    if (found.length === most) break;
    if (hint.includes(word)) continue;
    const colors = colorWord(hint, word);
    if (!words.some((w) => w !== word && fits(hint, colors, w))) found.push(hint);
  }
  return found;
}

export interface Step {
  hint: string;
  colors: TileColor[];
  /** The words still possible after this hint and the ones before it. */
  left: readonly string[];
}

/** What each hint in turn leaves possible. */
export function countdown(word: string, hints: readonly string[]): Step[] {
  const everyday = possibleWords(word.length);
  // The daily has a few words that aren't on the everyday list.
  let left = everyday.includes(word) ? everyday : [...everyday, word];
  return hints.map((hint) => {
    const colors = colorWord(hint, word);
    left = left.filter((w) => fits(hint, colors, w));
    return { hint, colors, left };
  });
}

export interface Asked {
  target: Target;
  hints: string[];
}

/** Whether an address asks for one of the daily's words, which come from the server. */
export const asksForDaily = (pathname: string) => (pathname.split('/')[3] ?? '').startsWith(DAILY);

/** What a Down to one address asks for: a word to play, or a friend's hints to guess it from. */
export function readTarget(pathname: string, played: readonly string[] = []): Asked | null {
  const [, , , id = '1', sent = ''] = pathname.split('/');
  const target = asksForDaily(pathname)
    ? dailyTarget(played, Number(id.slice(DAILY.length)))
    : TARGETS[Number(id) - 1];
  if (!target) return null;
  const { word, offLimits = word } = target;
  const hints = sent ? sent.split('-') : [];
  // A link can be edited, so it's held to the same rules as the hints.
  const sound = new RegExp(`^[a-z]{${SHORTEST_HINT},${LONGEST_HINT}}$`);
  const fair = (h: string) => sound.test(h) && !h.includes(word) && !h.includes(offLimits);
  return hints.length <= 12 && hints.every(fair) ? { target, hints } : null;
}

export const targetAddress = (id: string) => `/lab/down-to-one/${id}`;
export const hintsAddress = (id: string, hints: readonly string[]) =>
  `${targetAddress(id)}/${hints.join('-')}`;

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
