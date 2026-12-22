/**
 * Extra games: a pool of 6-letter puzzles any pair can play beyond the daily.
 * The daily never uses 6-letter words, so these can't spoil it or use up its
 * words. Built and paired like the practice pool, and append-only too: games
 * already played keep their place in it.
 */

import { createHash } from 'node:crypto';
import { EXTRA_LENGTH } from '@two-down/game';
import type { BankWord } from './bank.ts';
import { pairWords, practiceWords, type Practice } from './practice.ts';

/** How many extra games the pool aims for: plenty, so two partners rarely start on the same one. */
export const EXTRA_SIZE = 150;

/** Every puzzle in `previous`, then new ones up to `size`. */
export function buildExtra(options: {
  bank: readonly BankWord[];
  /** The private seed that sets the order. */
  seed: string;
  previous?: Practice | undefined;
  size?: number;
}): Practice {
  const { bank, seed, previous, size = EXTRA_SIZE } = options;
  const hash = (text: string) =>
    createHash('sha256').update(`2down:extra:${seed}:${text}`).digest('hex');
  const kept = previous?.puzzles ?? [];
  const fresh = pairWords(bank, EXTRA_LENGTH, practiceWords(previous), hash);
  return { puzzles: [...kept, ...fresh.slice(0, Math.max(0, size - kept.length))] };
}
