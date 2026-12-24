/**
 * Puzzles for the two solo experiments in the app's lab.
 *
 * - **Down to one:** you see a word and give hints for it until no other
 *   everyday word fits them, with no letter in the right spot. Every word here
 *   has a hint that does it alone.
 * - **What fits?** is the other way round: you get a hint and its colors, and
 *   find every word they fit.
 *
 * Neither uses a word the daily could, so they can't spoil it or use up its
 * supply. The first takes words the real scheduler refuses, because their own
 * letters give them away. The second takes any words outside the schedule, like
 * plurals and past tenses, which are never secrets.
 */

import { createHash } from 'node:crypto';
import { colorWord, type TileColor } from '@two-down/game';
import { commonHintWords, type BankWord } from './bank.ts';
import { schedulable } from './schedule.ts';
import { FAMILIAR_ZIPF } from './words.ts';

export const SOLO_LENGTH = 7;
/** How many hints to keep that do a Down to one word alone. */
const EXAMPLES = 8;
/** How many What fits? puzzles there are. */
const FITS = 60;
/** How many words the hint fits, puzzle by puzzle. */
const FIT_COUNTS = [1, 3, 4, 2];
/** Words most people know well: a round shouldn't turn on a word you've never seen. */
const WELL_KNOWN_ZIPF = 3.8;
/** Swear words are fine to play, but the game shouldn't bring them up itself. */
const RUDE = /fuck|shit|cunt|bitch|bastard|whor|slut|dick|cock|piss|porn|rape|rapis|tits/;
/** The sample game's words come first. How to play shows them, so they're never real answers either. */
const SAMPLES = ['dolphin', 'harvest'];

export interface SoloData {
  /** Everyday words of one length, most familiar first: what "possible" is counted from. */
  everyday: string[];
  /** `best` is the most familiar hints that fit only the word, with no letter in the right spot. */
  downToOne: { word: string; best: string[] }[];
  /** `fits` is every everyday word the hint's colors fit. */
  whatFits: { hint: string; colors: TileColor[]; fits: string[] }[];
}

export function buildSolo(bank: readonly BankWord[], familiarity: Map<string, number>): SoloData {
  const zipf = (w: string) => familiarity.get(w) ?? 0;
  const common = commonHintWords(familiarity)
    .filter((w) => !RUDE.test(w))
    .sort((a, b) => zipf(b) - zipf(a) || (a < b ? -1 : 1));
  // A hint is only fair to expect if it's a word most people would think of.
  const known = common.filter((w) => zipf(w) >= FAMILIAR_ZIPF);
  const everyday = common.filter((w) => w.length === SOLO_LENGTH);

  /** How many of each letter every everyday word has, 26 to a word. */
  const counts = new Uint8Array(everyday.length * 26);
  const code = (word: string, i: number) => word.charCodeAt(i) - 97;
  everyday.forEach((w, n) => {
    for (let i = 0; i < w.length; i++) {
      const at = n * 26 + code(w, i);
      counts[at] = (counts[at] ?? 0) + 1;
    }
  });

  /**
   * The everyday words that would color `hint` as `word` does, up to `limit` of
   * them. Two words color a hint alike when they match it in the same spots and
   * have as many of each of its letters, up to how many the hint has. That's
   * much quicker to check than coloring the hint for every word.
   */
  const fitting = (hint: string, word: string, limit: number) => {
    const letters = [...new Set(hint)].map((letter) => {
      const most = hint.split(letter).length - 1;
      return { at: code(letter, 0), most, found: Math.min(most, word.split(letter).length - 1) };
    });
    const fits: string[] = [];
    for (const [n, w] of everyday.entries()) {
      let same = true;
      for (let i = 0; same && i < hint.length; i++) {
        same = (hint[i] === w[i]) === (hint[i] === word[i]);
      }
      if (!same) continue;
      if (!letters.every((l) => Math.min(l.most, counts[n * 26 + l.at] ?? 0) === l.found)) continue;
      if (fits.push(w) === limit) break;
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

  const refused = bank
    .filter((w) => w.giveaways.length > 0 && w.word.length === SOLO_LENGTH)
    .filter((w) => w.zipf >= WELL_KNOWN_ZIPF)
    .map((w) => w.word);
  const downToOne = [...SAMPLES, ...shuffled(refused, 'down-to-one')].flatMap((word) => {
    const best: string[] = [];
    for (const hint of known) {
      if (Array.from(hint).some((letter, i) => letter === word[i])) continue;
      if (fitting(hint, word, 2).length === 1 && best.push(hint) === EXAMPLES) break;
    }
    return best.length > 0 ? [{ word, best }] : [];
  });

  const daily = new Set(schedulable(bank, false).map((w) => w.word));
  const taken = new Set<string>();
  const fair = (w: string) => zipf(w) >= WELL_KNOWN_ZIPF && !daily.has(w) && !taken.has(w);
  const hints = shuffled(
    known.filter((w) => w.length >= 4 && w.length <= 6),
    'hints',
  );
  const whatFits: SoloData['whatFits'] = [];
  for (const word of shuffled(everyday.filter(fair), 'what-fits')) {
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
