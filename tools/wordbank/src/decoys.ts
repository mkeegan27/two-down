/**
 * The decoy script. A hand is the partner's secret word plus four decoy
 * letters; decoys always show grey, so their job is to let the hinter build
 * real words that land letters in useful slots. Same word in, same decoys out.
 *
 * 1. Candidates: every letter not in the secret, minus J, Q, X and Z.
 * 2. For each set of four, find the common words the hand can spell, leaving
 *    out any that contain the secret itself.
 * 3. Reject the set if its letters let the hand spell a word matching the
 *    secret in 5 or more slots (HARVEST + D spells HARDEST), or 4 or more of a
 *    6-letter secret's, or if the hand has fewer than 3 vowels. A word the secret's own letters already give
 *    away (CHICKEN spells CHICK) can't be fixed by decoys; it's reported instead.
 * 4. Score: per slot, count words that would put the secret's letter there
 *    (a green), cap at 8, weight late slots most. Add 1/20 per spellable word.
 * 5. Keep the top 5 and pick one by SHA-256 of the word, so the choice can't be
 *    reasoned about but never changes.
 */

import { createHash } from 'node:crypto';
import { countVowels } from './words.ts';

export const DECOYS_PER_HAND = 4;
const NEVER_DECOYS = new Set('jqxz');
const MIN_VOWELS = 3;
/** A hint matching the secret in this many slots gives the word away: 5, or 4 of a 6-letter word's. */
const giveawayGreens = (secret: string) => Math.min(5, secret.length - 2);
const GREEN_CAP = 8;
const TOP_N = 5;
/** Slot weights, times 20 so scores stay whole numbers. Late slots need long hints, so they count most. */
const SLOT_WEIGHTS_20 = [20, 20, 20, 30, 40, 60, 80, 80];
export interface DecoySet {
  /** Four letters, alphabetical. */
  decoys: string;
  /** Score times 20: weighted greens plus one per spellable word. */
  score20: number;
  /** Common words the hand can spell. */
  hints: number;
  /** For each slot of the secret, how many of those words would turn it green. */
  greens: number[];
}

interface Group {
  hints: number;
  greens: number[];
  giveaway: boolean;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');
const BIT = new Map(ALPHABET.map((ch, i) => [ch, 1 << i]));

/** Letter counts per word, kept because every secret checks the same hint words. */
const countsCache = new Map<string, Map<string, number>>();

function letterCounts(word: string): Map<string, number> {
  let counts = countsCache.get(word);
  if (!counts) {
    counts = new Map();
    for (const ch of word) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    countsCache.set(word, counts);
  }
  return counts;
}

/** The slots where the word puts the secret's own letter. */
function greenSlots(word: string, secret: string): number[] {
  const slots: number[] = [];
  for (let i = 0; i < Math.min(word.length, secret.length); i++) {
    if (word[i] === secret[i]) slots.push(i);
  }
  return slots;
}

/**
 * The decoy letters a word needs on top of the secret's letters, as a bitmask,
 * or null when no hand could spell it: it needs a second copy of a secret
 * letter, a banned letter, any letter twice, or more than four letters.
 */
function neededLetters(word: string, have: Map<string, number>): number | null {
  let mask = 0;
  let needed = 0;
  for (const [ch, n] of letterCounts(word)) {
    const owned = have.get(ch) ?? 0;
    if (n <= owned) continue;
    if (owned > 0 || n > 1 || NEVER_DECOYS.has(ch)) return null;
    mask |= BIT.get(ch) ?? 0;
    needed++;
  }
  return needed <= DECOYS_PER_HAND ? mask : null;
}

/** Groups the common words by the decoy letters each one needs, so each set is a few lookups. */
function groupByNeededLetters(secret: string, commonWords: readonly string[]) {
  const have = letterCounts(secret);
  const groups = new Map<number, Group>();
  const inherent: string[] = [];
  const giveaway = giveawayGreens(secret);

  for (const word of commonWords) {
    if (word.includes(secret)) continue;
    const mask = neededLetters(word, have);
    if (mask === null) continue;

    let group = groups.get(mask);
    if (!group) {
      group = { hints: 0, greens: new Array<number>(secret.length).fill(0), giveaway: false };
      groups.set(mask, group);
    }
    const slots = greenSlots(word, secret);
    group.hints++;
    for (const i of slots) group.greens[i] = (group.greens[i] ?? 0) + 1;
    if (slots.length >= giveaway) {
      group.giveaway = true;
      if (mask === 0) inherent.push(word);
    }
  }
  return { groups, inherent };
}

function combinations<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  return items.flatMap((item, i) =>
    combinations(items.slice(i + 1), k - 1).map((rest) => [item, ...rest]),
  );
}

export interface DecoyRanking {
  /** Every safe decoy set, best first. */
  sets: DecoySet[];
  /** Words the secret's own letters spell that match it in 5 or more slots. */
  inherentGiveaways: string[];
}

export function rankDecoySets(secret: string, commonWords: readonly string[]): DecoyRanking {
  const { groups, inherent } = groupByNeededLetters(secret, commonWords);
  const candidates = ALPHABET.filter((ch) => !secret.includes(ch) && !NEVER_DECOYS.has(ch));
  const secretVowels = countVowels(secret);
  const sets: DecoySet[] = [];

  for (const letters of combinations(candidates, DECOYS_PER_HAND)) {
    const decoys = letters.join('');
    if (secretVowels + countVowels(decoys) < MIN_VOWELS) continue;

    // Every subset of the four decoys, including none of them.
    let subsets = [0];
    for (const ch of letters) subsets = subsets.flatMap((m) => [m, m | (BIT.get(ch) ?? 0)]);

    const greens = new Array<number>(secret.length).fill(0);
    let hints = 0;
    let giveaway = false;
    for (const mask of subsets) {
      const group = groups.get(mask);
      if (!group) continue;
      // Decoys can't take away what the secret's own letters already spell.
      if (mask !== 0 && group.giveaway) giveaway = true;
      hints += group.hints;
      group.greens.forEach((n, i) => (greens[i] = (greens[i] ?? 0) + n));
    }
    if (giveaway) continue;

    const weighted = greens.reduce(
      (sum, n, i) => sum + (SLOT_WEIGHTS_20[i] ?? 0) * Math.min(n, GREEN_CAP),
      0,
    );
    sets.push({ decoys, score20: weighted + hints, hints, greens });
  }

  sets.sort((a, b) => b.score20 - a.score20 || a.decoys.localeCompare(b.decoys));
  return { sets, inherentGiveaways: inherent };
}

export interface DecoyChoice extends DecoySet {
  inherentGiveaways: string[];
}

/** The decoys for a secret word: one of the five best sets, chosen by a hash of the word. */
export function chooseDecoys(secret: string, commonWords: readonly string[]): DecoyChoice | null {
  const { sets, inherentGiveaways } = rankDecoySets(secret, commonWords);
  const top = sets.slice(0, TOP_N);
  const hash = BigInt('0x' + createHash('sha256').update(secret).digest('hex'));
  const choice = top[Number(hash % BigInt(Math.max(top.length, 1)))];
  return choice ? { ...choice, inherentGiveaways } : null;
}
