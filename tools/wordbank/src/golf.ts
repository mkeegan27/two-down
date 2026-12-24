/**
 * Words for hint golf, an experiment in the app's lab: you see a word and look
 * for the shortest hint that could only mean that word.
 *
 * The words are ones the real scheduler refuses, because their own letters give
 * them away, so a round of golf can never spoil a daily. "Could only mean"
 * counts against every everyday word of the same length. Par is the length of
 * the shortest hint people know that leaves just the one.
 */

import { createHash } from 'node:crypto';
import { colorWord } from '@two-down/game';
import { commonHintWords, type BankWord } from './bank.ts';
import { FAMILIAR_ZIPF } from './words.ts';

export const GOLF_LENGTH = 7;
/** How many words there are to play. */
export const GOLF_HOLES = 60;
/** Words most people know well: a round shouldn't turn on a word you've never seen. */
const WELL_KNOWN_ZIPF = 3.8;
/** Past this, finding a hint is easy and trimming it is luck, so the word sits out. */
const LONGEST_PAR = 5;
/** The sample game's words come first. How to play shows them, so they're never real answers either. */
const SAMPLES = [
  { word: 'dolphin', decoys: 'ears' },
  { word: 'harvest', decoys: 'ounc' },
];
/** Swear words are fine to play as hints, but the game shouldn't bring them up itself. */
const RUDE = /fuck|shit|cunt|bitch|bastard|whor|slut|dick|cock|piss|porn|rape|rapis|tits/;

export interface GolfHole {
  word: string;
  decoys: string;
  par: number;
  /** Every hint people know that makes par, most familiar first. */
  best: string[];
}

export interface GolfData {
  holes: GolfHole[];
  /** Everyday words of the same length, most familiar first. */
  everyday: string[];
}

function canSpell(hand: string, word: string): boolean {
  const left = Array.from(hand);
  return Array.from(word).every((letter) => {
    const i = left.indexOf(letter);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
}

export function buildGolf(
  bank: readonly BankWord[],
  familiarity: Map<string, number>,
  holes = GOLF_HOLES,
): GolfData {
  const common = commonHintWords(familiarity)
    .filter((w) => !RUDE.test(w))
    .sort((a, b) => (familiarity.get(b) ?? 0) - (familiarity.get(a) ?? 0) || (a < b ? -1 : 1));
  const everyday = common.filter((w) => w.length === GOLF_LENGTH);
  // Par is fair only if it's a word most people would think of.
  const known = common.filter((w) => (familiarity.get(w) ?? 0) >= FAMILIAR_ZIPF);
  const onlyFits = (hint: string, word: string) => {
    const seen = colorWord(hint, word).join();
    return everyday.every((w) => w === word || colorWord(hint, w).join() !== seen);
  };
  const order = (word: string) => createHash('sha256').update(`2down:golf:${word}`).digest('hex');

  const refused = bank
    .filter(
      (w) => w.giveaways.length > 0 && w.word.length === GOLF_LENGTH && w.zipf >= WELL_KNOWN_ZIPF,
    )
    .sort((a, b) => (order(a.word) < order(b.word) ? -1 : 1));

  const built: GolfHole[] = [];
  for (const { word, decoys } of [...SAMPLES, ...refused]) {
    if (built.length === holes) break;
    const hints = known.filter((w) => !w.includes(word) && canSpell(word + decoys, w));
    for (let par = 3; par <= LONGEST_PAR; par++) {
      const best = hints.filter((w) => w.length === par && onlyFits(w, word));
      if (best.length === 0) continue;
      built.push({ word, decoys, par, best });
      break;
    }
  }
  return { holes: built, everyday };
}

export const serializeGolf = (golf: GolfData) => JSON.stringify(golf, null, 1) + '\n';
