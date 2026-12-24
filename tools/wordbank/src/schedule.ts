/**
 * The puzzle scheduler: turns the bank into a dated list of puzzles.
 *
 * - Two words of about the same difficulty each day, so neither partner always
 *   gets the hard one, and never two that start with the same three letters.
 * - A weekly curve: Monday easiest, Saturday hardest, Sunday an 8-letter day.
 * - No word is ever used twice, and words whose own letters give them away
 *   (CHICKEN spells CHICK) are never scheduled.
 * - Seeded by date and a private seed, so the same bank and seed always build
 *   the same schedule, and nobody without the seed can work it out.
 * - Append-only: every puzzle already played, and the next few days, are kept
 *   exactly as they were by every rebuild, so any past day can be played again.
 */

import { createHash } from 'node:crypto';
import {
  addDays,
  daysBetween,
  weekday,
  wordLengthOn,
  type IsoDate,
  type PuzzleWord,
} from '@two-down/game';
import type { BankWord } from './bank.ts';

export interface Puzzle {
  date: IsoDate;
  /** Seat 1 solves the first word, seat 2 the second. */
  words: [PuzzleWord, PuzzleWord];
}

export interface Schedule {
  start: IsoDate;
  puzzles: Puzzle[];
}

/** Difficulty bands by weekday, Sunday first, as fractions of each length's words ranked easy to hard. */
const BANDS: readonly (readonly [number, number])[] = [
  [0.2, 0.8], // Sunday: 8 letters is the hard part, so mid-range words
  [0, 0.3],
  [0.15, 0.45],
  [0.3, 0.6],
  [0.45, 0.75],
  [0.6, 0.9],
  [0.7, 1],
];
/** How far apart in difficulty a day's two words may be. */
const PAIR_SPREAD = 0.1;
const GREEN_WEIGHTS = [1, 1, 1, 1.5, 2, 3, 4, 4];

/** Words fit to schedule: no built-in giveaway, and after launch, approved by hand. */
export function schedulable(bank: readonly BankWord[], approvedOnly: boolean): BankWord[] {
  return bank.filter((w) => w.giveaways.length === 0 && (!approvedOnly || w.approved));
}

/**
 * Each word's difficulty from 0 (easiest) to 1 (hardest) among words of its
 * length: the average of how unfamiliar it is and how hard its hand makes it
 * to clue late slots.
 */
export function rankDifficulty(words: readonly BankWord[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const length of new Set(words.map((w) => w.word.length))) {
    const group = words.filter((w) => w.word.length === length);
    const clueability = (w: BankWord) =>
      w.greens.reduce((sum, n, i) => sum + (GREEN_WEIGHTS[i] ?? 0) * Math.min(n, 8), 0);
    const unfamiliar = percentiles(group, (a, b) => b.zipf - a.zipf);
    const hardToClue = percentiles(group, (a, b) => clueability(b) - clueability(a));
    const combined = group.map((w) => ({
      w,
      score: ((unfamiliar.get(w) ?? 0) + (hardToClue.get(w) ?? 0)) / 2,
    }));
    const ranked = percentiles(
      combined,
      (a, b) => a.score - b.score || a.w.word.localeCompare(b.w.word),
    );
    for (const entry of combined) result.set(entry.w.word, ranked.get(entry) ?? 0);
  }
  return result;
}

/** Position of each item in sorted order, scaled to 0..1. */
function percentiles<T>(items: readonly T[], compare: (a: T, b: T) => number): Map<T, number> {
  const sorted = [...items].sort(compare);
  const last = Math.max(sorted.length - 1, 1);
  return new Map(sorted.map((item, i) => [item, i / last]));
}

/** A small seeded generator (mulberry32), seeded from the date so each day stands alone. */
function randomFor(seed: string, date: IsoDate): () => number {
  let state = createHash('sha256').update(`2down:${seed}:${date}`).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toPuzzleWord = ({ word, decoys }: BankWord): PuzzleWord => ({ word, decoys });
const clash = (a: string, b: string) => a.slice(0, 3) === b.slice(0, 3);

export interface ScheduleOptions {
  bank: readonly BankWord[];
  /** The private seed that sets the order. */
  seed: string;
  /** The first puzzle ever, not the first new one. */
  start: IsoDate;
  days: number;
  /**
   * How many days are enough if the words run out. The schedule then ends
   * early instead of failing. Leave out to need every day.
   */
  enough?: number;
  /** After launch, only hand-approved words are scheduled. */
  launched: boolean;
  /** The schedule being replaced, whose puzzles up to `frozenThrough` must not change. */
  previous?: Schedule;
  frozenThrough?: IsoDate;
  /**
   * Words set aside for practice games (see practice.ts), never scheduled.
   * A pick that lands on one moves to the next word in line, without another
   * draw, so setting aside words the schedule never chose leaves it unchanged.
   */
  reserved?: ReadonlySet<string>;
}

export function buildSchedule(options: ScheduleOptions): Schedule {
  const { bank, seed, start, days, enough = days, launched, previous, frozenThrough } = options;
  const reserved = options.reserved ?? new Set<string>();
  const pool = schedulable(bank, launched);
  const ranks = rankDifficulty(pool);
  const difficulty = (w: BankWord) => ranks.get(w.word) ?? 0;
  const used = new Set<string>();
  const puzzles: Puzzle[] = [];

  const frozen = new Map<IsoDate, Puzzle>();
  if (previous && frozenThrough) {
    for (const puzzle of previous.puzzles) {
      if (daysBetween(puzzle.date, frozenThrough) >= 0) frozen.set(puzzle.date, puzzle);
    }
  }
  for (const puzzle of frozen.values()) for (const { word } of puzzle.words) used.add(word);

  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const kept = frozen.get(date);
    if (kept) {
      puzzles.push(kept);
      continue;
    }

    const length = wordLengthOn(date);
    const random = randomFor(seed, date);
    const pick = (fits: (w: BankWord) => boolean): BankWord | null => {
      const [lo, hi] = BANDS[weekday(date)] ?? [0, 1];
      // Widen the band step by step if it runs dry, rather than fail the year.
      for (let widen = 0; widen <= 1; widen += 0.1) {
        const options = pool.filter((w) => {
          const d = difficulty(w);
          return (
            w.word.length === length &&
            !used.has(w.word) &&
            d >= lo - widen &&
            d <= hi + widen &&
            fits(w)
          );
        });
        const at = Math.floor(random() * options.length);
        for (let step = 0; step < options.length; step++) {
          const choice = options[(at + step) % options.length];
          if (choice && !reserved.has(choice.word)) return choice;
        }
      }
      return null;
    };

    const first = pick(() => true);
    if (first) used.add(first.word);
    const second =
      first &&
      pick(
        (w) =>
          Math.abs(difficulty(w) - difficulty(first)) <= PAIR_SPREAD && !clash(w.word, first.word),
      );
    if (!second) {
      if (i >= enough) break;
      throw new Error(`Ran out of ${length}-letter words on ${date}. Approve more words.`);
    }
    used.add(second.word);

    puzzles.push({ date, words: [toPuzzleWord(first), toPuzzleWord(second)] });
  }

  return { start, puzzles };
}

/**
 * Problems with a schedule, as sentences; empty when it's sound. Puzzles up to
 * `frozenThrough` aren't held to today's bank: a word vetoed or given new
 * decoys since it was played stays as it was.
 */
export function checkSchedule(
  schedule: Schedule,
  bank: readonly BankWord[],
  reserved: ReadonlySet<string> = new Set(),
  frozenThrough?: IsoDate,
): string[] {
  const problems: string[] = [];
  const byWord = new Map(bank.map((w) => [w.word, w]));
  const seen = new Set<string>();

  schedule.puzzles.forEach((puzzle, i) => {
    const { date, words } = puzzle;
    if (date !== addDays(schedule.start, i)) problems.push(`${date}: out of order`);
    const frozen = frozenThrough !== undefined && daysBetween(date, frozenThrough) >= 0;
    for (const { word, decoys } of words) {
      const entry = byWord.get(word);
      if (frozen) {
        // Already played, or about to be.
      } else if (!entry) problems.push(`${date}: ${word} isn't in the bank`);
      else if (entry.decoys !== decoys) problems.push(`${date}: ${word} has stale decoys`);
      else if (entry.giveaways.length) problems.push(`${date}: ${word} gives itself away`);
      if (word.length !== wordLengthOn(date)) problems.push(`${date}: ${word} is the wrong length`);
      if (seen.has(word)) problems.push(`${date}: ${word} was already used`);
      if (reserved.has(word)) problems.push(`${date}: ${word} is set aside for practice`);
      seen.add(word);
    }
    if (clash(words[0].word, words[1].word)) problems.push(`${date}: the two words clash`);
  });
  return problems;
}
