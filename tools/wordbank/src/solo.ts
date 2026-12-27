/**
 * Puzzles for the two solo experiments in the app's lab.
 *
 * - **Down to one:** you see a word and give hints for it until no other
 *   everyday word fits them. Every word here has a hint that does it alone.
 * - **What fits?** is the other way round: you get a hint and its colors, and
 *   find every word they fit.
 *
 * Neither uses a word the daily could, so they can't spoil it or use up its
 * supply. They take words outside the schedule, like plurals and past tenses,
 * which are never secrets. Down to one keeps to the ones with no familiar word
 * inside to give away as a hint, apart from a few where that word is off limits.
 */

import { createHash } from 'node:crypto';
import { colorWord, type TileColor } from '@two-down/game';
import { commonHintWords, type BankWord } from './bank.ts';
import { schedulable } from './schedule.ts';
import { FAMILIAR_ZIPF } from './words.ts';

/** How long Down to one's words can be, like the daily's and the extra games'. */
export const LENGTHS = [6, 7, 8] as const;
/** How long What fits? words are. */
const FITS_LENGTH = 7;
/** A familiar word this long inside another is an obvious hint for it. */
const OBVIOUS = 4;
/** One word in this many has an obvious hint that's off limits, starting with the fifth. */
const OFF_LIMITS_EVERY = 6;
const FIRST_OFF_LIMITS = 5;
/** The fewest letters a hint can have. */
const SHORTEST_HINT = 3;
/** How many hints to keep that do a Down to one word alone. */
const EXAMPLES = 8;
/** How many What fits? puzzles there are. */
const FITS = 60;
/** How many words the hint fits, puzzle by puzzle. */
const FIT_COUNTS = [1, 3, 4, 2];
/** Words most people know well: a round shouldn't turn on a word you've never seen. */
const WELL_KNOWN_ZIPF = 3.8;
/** Swear words are fine to play, but the game shouldn't bring them up itself. */
export const RUDE = /fuck|shit|cunt|bitch|bastard|whor|slut|dick|cock|piss|porn|rape|rapis|tits/;
/** Names the word list also has as words, and British spellings of words the bank has in American. */
const ODD = [
  ...['broncos', 'davies', 'manila', 'newton'],
  ...['colour', 'favour', 'harbour', 'honour', 'humour', 'labour'],
];
/** The sample game's words come first. How to play shows them, so they're never real answers either. */
const SAMPLES = ['dolphin', 'harvest'];
/** Words no solo game should use, besides the ones turned down for the daily by hand. */
export const UNFIT = [...ODD, ...SAMPLES];

export interface SoloData {
  /** Everyday words by length, most familiar first: what "possible" is counted from. */
  everyday: Record<string, string[]>;
  /** `best` is the most familiar hints that fit only the word. No hint may have `offLimits` in it. */
  downToOne: {
    word: string;
    offLimits?: string;
    best: string[];
    /** How many letters the shortest familiar hint that fits only the word has. */
    fewest: number;
  }[];
  /** `fits` is every everyday word the hint's colors fit. */
  whatFits: { hint: string; colors: TileColor[]; fits: string[] }[];
}

export function buildSolo(
  bank: readonly BankWord[],
  familiarity: Map<string, number>,
  vetoed: readonly string[],
): SoloData {
  const zipf = (w: string) => familiarity.get(w) ?? 0;
  const common = commonHintWords(familiarity)
    .filter((w) => !RUDE.test(w))
    .sort((a, b) => zipf(b) - zipf(a) || (a < b ? -1 : 1));
  // A hint is only fair to expect if it's a word most people would think of.
  const known = common.filter((w) => zipf(w) >= FAMILIAR_ZIPF);
  const everyday = Object.fromEntries(
    LENGTHS.map((length) => [length, common.filter((w) => w.length === length)]),
  );

  const code = (word: string, i: number) => word.charCodeAt(i) - 97;
  /** Every everyday word's letters in order, and how many of each it has, 26 to a word. */
  const tables = new Map(
    LENGTHS.map((length) => {
      const words = everyday[length] ?? [];
      const spelled = new Uint8Array(words.length * length);
      const counts = new Uint8Array(words.length * 26);
      words.forEach((w, n) => {
        for (let i = 0; i < length; i++) {
          const letter = code(w, i);
          spelled[n * length + i] = letter;
          counts[n * 26 + letter] = (counts[n * 26 + letter] ?? 0) + 1;
        }
      });
      return [length as number, { words, spelled, counts }];
    }),
  );

  /**
   * The everyday words that would color `hint` as `word` does, up to `limit` of
   * them. Two words color a hint alike when they match it in the same spots and
   * have as many of each of its letters, up to how many the hint has. That's
   * much quicker to check than coloring the hint for every word.
   */
  const fitting = (hint: string, word: string, limit: number) => {
    const { length } = word;
    const table = tables.get(length);
    if (!table) throw new Error(`No everyday words of ${length} letters`);
    const { words, spelled, counts } = table;
    const spots = Array.from(hint.slice(0, length), (letter, i) => ({
      i,
      letter: code(letter, 0),
      match: letter === word[i],
    }));
    const letters = Array.from(new Set(hint), (letter) => {
      const most = hint.split(letter).length - 1;
      return {
        letter: code(letter, 0),
        most,
        found: Math.min(most, word.split(letter).length - 1),
      };
    });
    const fits: string[] = [];
    next: for (let n = 0; n < words.length; n++) {
      for (const { i, letter, match } of spots) {
        if ((spelled[n * length + i] === letter) !== match) continue next;
      }
      for (const { letter, most, found } of letters) {
        if (Math.min(most, counts[n * 26 + letter] ?? 0) !== found) continue next;
      }
      if (fits.push(words[n] ?? '') === limit) break;
    }
    return fits;
  };
  /** An order that looks random but never changes. */
  const shuffled = (words: readonly string[], use: string) => {
    const hash = new Map(
      words.map((w) => [w, createHash('sha256').update(`2down:${use}:${w}`).digest('hex')]),
    );
    return words.toSorted((a, b) => ((hash.get(a) ?? '') < (hash.get(b) ?? '') ? -1 : 1));
  };

  const daily = new Set(schedulable(bank, false).map((w) => w.word));
  /** Turned down for the daily by hand, so not right for this either. */
  const unfit = new Set([...vetoed, ...UNFIT]);
  const obvious = known.filter((w) => w.length >= OBVIOUS);
  const inside = (word: string) => obvious.filter((w) => w !== word && word.includes(w));
  const spare = Object.values(everyday)
    .flat()
    .filter((w) => zipf(w) >= WELL_KNOWN_ZIPF && !daily.has(w) && !unfit.has(w));
  const subtle = shuffled(
    spare.filter((w) => inside(w).length === 0),
    'down-to-one',
  );
  // A word that starts it puts every letter in the right spot. It has to be the
  // one obvious hint, so ruling it out is enough.
  const guarded = shuffled(spare, 'off-limits').flatMap((word) => {
    const long = inside(word).filter((w) => w.length > OBVIOUS);
    const offLimits = long.find(
      (w) =>
        w.length === 5 &&
        word.startsWith(w) &&
        zipf(w) >= WELL_KNOWN_ZIPF &&
        long.every((l) => l.includes(w)),
    );
    return offLimits ? [{ word, offLimits }] : [];
  });
  const targets: { word: string; offLimits?: string }[] = SAMPLES.map((word) => ({ word }));
  for (const word of subtle) {
    if ((targets.length + 1) % OFF_LIMITS_EVERY === FIRST_OFF_LIMITS % OFF_LIMITS_EVERY) {
      const next = guarded.shift();
      if (next) targets.push(next);
    }
    targets.push({ word });
  }
  const byLength = known
    .filter((w) => w.length >= SHORTEST_HINT)
    .toSorted((a, b) => a.length - b.length);
  const downToOne = targets.flatMap((target) => {
    const { word, offLimits = word } = target;
    const alone = (hint: string) =>
      !hint.includes(word) && !hint.includes(offLimits) && fitting(hint, word, 2).length === 1;
    const best: string[] = [];
    for (const hint of known) {
      if (hint.length >= SHORTEST_HINT && alone(hint) && best.push(hint) === EXAMPLES) break;
    }
    const fewest = byLength.find(alone)?.length;
    return fewest === undefined ? [] : [{ ...target, best, fewest }];
  });

  const taken = new Set<string>();
  const fair = (w: string) => zipf(w) >= WELL_KNOWN_ZIPF && !daily.has(w) && !taken.has(w);
  const hints = shuffled(
    known.filter((w) => w.length >= 4 && w.length <= 6),
    'hints',
  );
  const whatFits: SoloData['whatFits'] = [];
  for (const word of shuffled((everyday[FITS_LENGTH] ?? []).filter(fair), 'what-fits')) {
    if (whatFits.length === FITS) break;
    if (!fair(word)) continue;
    const count = FIT_COUNTS[whatFits.length % FIT_COUNTS.length] ?? 1;
    // Each word looks at its own stretch of the hints, so they don't repeat.
    const from = (whatFits.length * 97) % hints.length;
    for (const hint of [...hints.slice(from), ...hints.slice(0, from)].slice(0, 400)) {
      const colors = colorWord(hint, word);
      const placed = colors.filter((c) => c === 'green').length;
      const found = colors.filter((c) => c !== 'grey').length;
      // Enough to go on, without most of the word already filled in.
      if (placed > 3 || found < 3 || word.includes(hint)) continue;
      const fits = fitting(hint, word, count + 1);
      if (fits.length !== count || !fits.every(fair)) continue;
      whatFits.push({ hint, colors, fits });
      for (const w of fits) taken.add(w);
      break;
    }
  }
  return { everyday, downToOne, whatFits };
}

export const serializeSolo = (solo: SoloData) => JSON.stringify(solo, null, 1) + '\n';
