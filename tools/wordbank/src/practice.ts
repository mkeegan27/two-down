/**
 * Practice puzzles: a pool set aside from the daily schedule, for extra games
 * played through a practice link. The scheduler never uses these words, so
 * practicing can't spoil a daily puzzle.
 *
 * - Built from bank words the schedule doesn't use, paired by difficulty like
 *   a daily (similar difficulty, never the same first three letters).
 * - Three 7-letter puzzles, then an 8-letter one, repeating.
 * - Append-only: a rebuild keeps every puzzle already in the pool, in order,
 *   and only adds new ones after them. The one exception is a puzzle whose word
 *   has since left the bank: a new one takes its place. Games already started
 *   keep their own copy of the words, and used words stay set aside for good.
 * - Seeded by the words and a private seed, so the same bank, schedule and
 *   seed build the same pool.
 */

import { createHash } from 'node:crypto';
import type { PuzzleWord } from '@two-down/game';
import type { BankWord } from './bank.ts';
import { rankDifficulty, schedulable, type Schedule } from './schedule.ts';

export interface PracticePuzzle {
  /** Seat 1 (who started the practice game) solves the first word, seat 2 the second. */
  words: [PuzzleWord, PuzzleWord];
}

export interface Practice {
  puzzles: PracticePuzzle[];
}

/** How many practice puzzles the pool aims for. */
export const PRACTICE_SIZE = 40;
/** The middle of the difficulty range: no gimmes, no stumpers. */
const BAND: readonly [number, number] = [0.1, 0.8];
const PAIR_SPREAD = 0.1;

const clash = (a: string, b: string) => a.slice(0, 3) === b.slice(0, 3);
const toPuzzleWord = ({ word, decoys }: BankWord): PuzzleWord => ({ word, decoys });

/** Every word in a practice pool. */
export function practiceWords(practice: Practice | undefined): Set<string> {
  return new Set(practice?.puzzles.flatMap((p) => p.words.map((w) => w.word)) ?? []);
}

/**
 * Whether today's bank still has both of a puzzle's words, with the same
 * decoys. A word vetoed since the pool was built fails this.
 */
export function stillSound(puzzle: PracticePuzzle, bank: ReadonlyMap<string, BankWord>): boolean {
  return puzzle.words.every(({ word, decoys }) => {
    const entry = bank.get(word);
    return entry?.decoys === decoys && entry.giveaways.length === 0;
  });
}

/** The words of every puzzle in a pool that a rebuild will replace. */
export function unsoundWords(pool: Practice | undefined, bank: readonly BankWord[]): string[] {
  const byWord = new Map(bank.map((w) => [w.word, w]));
  return (pool?.puzzles ?? [])
    .filter((p) => !stillSound(p, byWord))
    .flatMap((p) => p.words.map((w) => w.word));
}

/**
 * Pairs of schedulable words of one length that aren't `taken`: alike in
 * difficulty, then shuffled by a hash of their words.
 */
export function pairWords(
  bank: readonly BankWord[],
  length: number,
  taken: ReadonlySet<string>,
  hash: (text: string) => string,
): PracticePuzzle[] {
  const pool = schedulable(bank, false);
  const ranks = rankDifficulty(pool);
  const difficulty = (w: BankWord) => ranks.get(w.word) ?? 0;
  const free = pool
    .filter((w) => w.word.length === length && !taken.has(w.word))
    .filter((w) => difficulty(w) >= BAND[0] && difficulty(w) <= BAND[1])
    .sort((a, b) => difficulty(a) - difficulty(b) || a.word.localeCompare(b.word));
  const pairs: PracticePuzzle[] = [];
  for (let i = 0; i + 1 < free.length;) {
    const a = free[i];
    const b = free[i + 1];
    if (!a || !b) break;
    if (!clash(a.word, b.word) && difficulty(b) - difficulty(a) <= PAIR_SPREAD) {
      // Which word goes to which seat is a coin flip, so the starter doesn't always get the easier one.
      const flip = hash(a.word + b.word).charCodeAt(0) % 2 === 1;
      pairs.push({
        words: flip ? [toPuzzleWord(b), toPuzzleWord(a)] : [toPuzzleWord(a), toPuzzleWord(b)],
      });
      i += 2;
    } else i += 1;
  }
  const key = (p: PracticePuzzle) => hash(p.words[0].word + p.words[1].word);
  return pairs.sort((x, y) => key(x).localeCompare(key(y)));
}

/**
 * The practice pool: every puzzle in `previous` that's still sound, in its
 * place, with new ones filling the gaps and then the rest up to `size`,
 * from schedulable words that neither the schedule nor the pool already uses.
 */
export function buildPractice(options: {
  bank: readonly BankWord[];
  /** The private seed that sets the order. */
  seed: string;
  schedule: Schedule;
  previous?: Practice;
  /** Words from pools since replaced, never used again. */
  retired?: Iterable<string>;
  size?: number;
}): Practice {
  const { bank, seed, schedule, previous, retired = [], size = PRACTICE_SIZE } = options;
  const hash = (text: string) =>
    createHash('sha256').update(`2down:practice:${seed}:${text}`).digest('hex');
  const kept = previous?.puzzles ?? [];
  const taken = new Set([...practiceWords(previous), ...retired]);
  for (const p of schedule.puzzles) for (const { word } of p.words) taken.add(word);

  const pairsOf = (length: number) => pairWords(bank, length, taken, hash);
  const sevens = pairsOf(7);
  const eights = pairsOf(8);
  const byWord = new Map(bank.map((w) => [w.word, w]));
  const puzzles: PracticePuzzle[] = [];
  while (puzzles.length < Math.max(size, kept.length)) {
    const old = kept[puzzles.length];
    const next =
      old && stillSound(old, byWord)
        ? old
        : puzzles.length % 4 === 3
          ? (eights.shift() ?? sevens.shift())
          : (sevens.shift() ?? eights.shift());
    if (!next) {
      if (puzzles.length < kept.length) throw new Error('Ran out of words for practice puzzles.');
      break;
    }
    puzzles.push(next);
  }
  return { puzzles };
}

/** Problems with a practice pool, as sentences; empty when it's sound. */
export function checkPractice(
  practice: Practice,
  bank: readonly BankWord[],
  schedule: Schedule,
  name = 'practice',
): string[] {
  const problems: string[] = [];
  const byWord = new Map(bank.map((w) => [w.word, w]));
  const scheduled = new Set(schedule.puzzles.flatMap((p) => p.words.map((w) => w.word)));
  const seen = new Set<string>();
  practice.puzzles.forEach(({ words }, i) => {
    const at = `${name} ${i + 1}`;
    for (const { word, decoys } of words) {
      const entry = byWord.get(word);
      if (!entry) problems.push(`${at}: ${word} isn't in the bank`);
      else if (entry.decoys !== decoys) problems.push(`${at}: ${word} has stale decoys`);
      else if (entry.giveaways.length) problems.push(`${at}: ${word} gives itself away`);
      if (scheduled.has(word)) problems.push(`${at}: ${word} is also a daily word`);
      if (seen.has(word)) problems.push(`${at}: ${word} was already used`);
      seen.add(word);
    }
    if (words[0].word.length !== words[1].word.length) problems.push(`${at}: lengths differ`);
    if (clash(words[0].word, words[1].word)) problems.push(`${at}: the two words clash`);
  });
  return problems;
}
