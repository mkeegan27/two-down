/**
 * Extra games: a pool of 6-letter puzzles any pair can play beyond the daily.
 * The daily never uses 6-letter words, so these can't spoil it or use up its
 * words. Built and paired like the practice pool, and append-only too: every
 * puzzle keeps its place, and one whose word leaves the bank is replaced there.
 */

import { createHash } from 'node:crypto';
import { EXTRA_LENGTH } from '@two-down/game';
import type { BankWord } from './bank.ts';
import { pairWords, practiceWords, stillSound, type Practice } from './practice.ts';

/** How many extra games the pool aims for: plenty, so two partners rarely start on the same one. */
export const EXTRA_SIZE = 150;

/** Every puzzle in `previous` that's still sound, in its place, then new ones up to `size`. */
export function buildExtra(options: {
  bank: readonly BankWord[];
  /** The private seed that sets the order. */
  seed: string;
  previous?: Practice | undefined;
  /** Words from puzzles since replaced, never used again. */
  retired?: Iterable<string>;
  size?: number;
}): Practice {
  const { bank, seed, previous, retired = [], size = EXTRA_SIZE } = options;
  const hash = (text: string) =>
    createHash('sha256').update(`2down:extra:${seed}:${text}`).digest('hex');
  const kept = previous?.puzzles ?? [];
  const taken = new Set([...practiceWords(previous), ...retired]);
  const fresh = pairWords(bank, EXTRA_LENGTH, taken, hash);
  const byWord = new Map(bank.map((w) => [w.word, w]));
  const puzzles = kept.map((old) => {
    const next = stillSound(old, byWord) ? old : fresh.shift();
    if (!next) throw new Error('Ran out of words for extra games.');
    return next;
  });
  return { puzzles: [...puzzles, ...fresh.slice(0, Math.max(0, size - kept.length))] };
}
