/**
 * The secret-word bank: familiar 6-, 7- and 8-letter words that aren't simple
 * inflections, each with its decoys and green counts. Words vetoed in
 * `data/review.json` are left out; approved ones are marked so.
 */

import { readFileSync } from 'node:fs';
import { WORD_LENGTHS } from '@two-down/game';
import { chooseDecoys } from './decoys.ts';
import { COMMON_ZIPF, FAMILIAR_ZIPF, dataPath, isInflected } from './words.ts';

export interface Review {
  /** Checked by hand and fine to schedule after launch. */
  approved: string[];
  /** Never a secret word: proper nouns, dated or loaded words, anything that feels off. */
  vetoed: string[];
}

export interface BankWord {
  word: string;
  /** wordfreq Zipf; higher is more familiar. */
  zipf: number;
  decoys: string;
  /** Per slot, how many common words the hand can spell that turn it green. */
  greens: number[];
  /** Common words the hand can spell. */
  hints: number;
  /**
   * Common words the secret's own letters spell that match it in 5 or more
   * slots, or 4 of 6 (CHICKEN spells CHICK). Decoys can't prevent these, so the
   * scheduler leaves such words out.
   */
  giveaways: string[];
  approved: boolean;
}

export function readReview(): Review {
  return JSON.parse(readFileSync(dataPath('review.json'), 'utf8')) as Review;
}

/** Candidates for the bank, before review: familiar, the right length, not inflected. */
export function candidateWords(dictionary: readonly string[], familiarity: Map<string, number>) {
  const all = new Set(dictionary);
  const lengths = new Set<number>(WORD_LENGTHS);
  return dictionary.filter(
    (w) =>
      lengths.has(w.length) && (familiarity.get(w) ?? 0) >= FAMILIAR_ZIPF && !isInflected(w, all),
  );
}

/** Words a player would plausibly play as a hint, for scoring decoys. */
export function commonHintWords(familiarity: Map<string, number>) {
  return [...familiarity]
    .filter(([w, zipf]) => zipf >= COMMON_ZIPF && w.length >= 3 && w.length <= 8)
    .map(([w]) => w);
}

export function buildBank(
  dictionary: readonly string[],
  familiarity: Map<string, number>,
  review: Review,
): BankWord[] {
  const vetoed = new Set(review.vetoed);
  const approved = new Set(review.approved);
  const common = commonHintWords(familiarity);
  const bank: BankWord[] = [];

  for (const word of candidateWords(dictionary, familiarity)) {
    if (vetoed.has(word)) continue;
    const choice = chooseDecoys(word, common);
    if (!choice) continue; // no safe decoy set at all: not a playable secret
    bank.push({
      word,
      zipf: familiarity.get(word) ?? 0,
      decoys: choice.decoys,
      greens: choice.greens,
      hints: choice.hints,
      giveaways: choice.inherentGiveaways,
      approved: approved.has(word),
    });
  }
  return bank.sort((a, b) => a.word.length - b.word.length || a.word.localeCompare(b.word));
}

/** One word per line, so a change to the bank reads as a small diff. */
export function serializeBank(bank: readonly BankWord[]): string {
  return '[\n' + bank.map((w) => '  ' + JSON.stringify(w)).join(',\n') + '\n]\n';
}

export function readBank(): BankWord[] {
  return JSON.parse(readFileSync(dataPath('bank.json'), 'utf8')) as BankWord[];
}
