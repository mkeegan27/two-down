/**
 * Lifetime stats: each finished game boiled down to a few numbers, and the
 * totals for the pair and for each player. Like the share card, a summary
 * never holds a letter of the puzzle, so it's safe to keep forever.
 *
 * The pair wins or loses together, so streaks are the pair's. Each player
 * solves their own word, so "solved", "solved on turn", "first try" and the
 * chart of turns to solve are each player's. So is a
 * "one-hint solve", while the best hint counts for whoever gave it.
 */

import { type IsoDate, addDays, partnerOf } from '@two-down/pair';
import { bestHint, type BestHint } from './best-hint.ts';
import { countsAsTurn, gameStatus, type Progress } from './game.ts';
import { MAX_TURNS, type Seat } from './index.ts';

export interface GameSummary {
  date: IsoDate;
  /** Both words solved, the words revealed, or the turn cap ran out. */
  result: 'won' | 'revealed' | 'lost';
  /** Turns used in all. Passes are free. */
  turns: number;
  /** The turn (from 1, counting both players' turns) each seat solved on, or null. */
  solvedOn: Record<Seat, number | null>;
  /** Wrong guesses each seat made. */
  misses: Record<Seat, number>;
  /** Hints each seat gave. */
  hints: Record<Seat, number>;
  /**
   * Who gave the best hint and how much it told, or null if none told anything.
   * Missing from games summed up before this was kept.
   */
  best?: { seat: Seat; steps: number } | null;
  /**
   * How long both words were. Missing from games summed up before this was
   * kept, which were all the day's puzzle: `wordLengthOn` has theirs.
   */
  length?: number;
}

/** A finished game's summary, or null while it's still being played. */
export function summarize(
  date: IsoDate,
  game: Progress,
  gaveUp: boolean,
  length: number,
): GameSummary | null {
  const status = gameStatus(game);
  if (status === 'playing' && !gaveUp) return null;
  const solvedOn: Record<Seat, number | null> = { 1: null, 2: null };
  const misses: Record<Seat, number> = { 1: 0, 2: 0 };
  const hints: Record<Seat, number> = { 1: 0, 2: 0 };
  const counted = game.turns.filter(countsAsTurn);
  counted.forEach((turn, i) => {
    if (turn.kind === 'hint') hints[turn.seat]++;
    else if (turn.kind === 'guess' && turn.correct) solvedOn[turn.seat] = i + 1;
    else if (turn.kind === 'guess') misses[turn.seat]++;
  });
  const best = bestHint(game.turns);
  return {
    date,
    result: status === 'won' ? 'won' : status === 'lost' ? 'lost' : 'revealed',
    turns: counted.length,
    solvedOn,
    misses,
    hints,
    best: best && { seat: best.hint.seat, steps: best.steps },
    length,
  };
}

export interface PairStats {
  /** Games finished, won or not. */
  played: number;
  /** Games where both words were solved. */
  won: number;
  /** Days in a row, up to today, solved together. Still alive if today isn't played yet. */
  streak: number;
  longestStreak: number;
  /** Mean turns over the games won, or null before the first win. */
  averageTurns: number | null;
  /**
   * Games won in each number of turns: index 0 is 1 turn, through `MAX_TURNS`;
   * the last entry counts every win past the cap. The app now charts each
   * player's `solvedOn`, but one left open since an older version reads this.
   */
  distribution: number[];
}

export interface PlayerStats {
  /** Games this player finished with their partner. */
  played: number;
  /** Games where this player solved their own word. */
  solved: number;
  /** Mean turn this player solved their word on, or null before the first. */
  averageSolvedOn: number | null;
  /** Words solved on each turn, with the last entry for any past `MAX_TURNS`. */
  solvedOn: number[];
  /** Words solved without a wrong guess. */
  firstTry: number;
  /** Games where they gave the best hint. */
  bestHints: number;
  /** Words solved after a single hint from their partner. */
  oneHintSolves: number;
}

export interface TeamStats {
  pair: PairStats;
  players: Record<Seat, PlayerStats>;
  /** The most recent finished game, so a chart can mark it. */
  latest: GameSummary | null;
  /** The day of the pair's best hint ever, the earlier one on a tie, or null before the first. */
  bestHintOn: IsoDate | null;
}

/** A finished game's best hint, with the word it was about. */
export interface AnsweredHint extends BestHint {
  answer: string;
}

/** What the stats screen shows: the totals, with the best hint itself from that day's game. */
export interface LifetimeStats extends TeamStats {
  bestHint: AnsweredHint | null;
}

/** How many of `turns` were each turn: index 0 is turn 1, and the last entry is any past `MAX_TURNS`. */
const countTurns = (turns: readonly number[]): number[] =>
  Array.from(
    { length: MAX_TURNS + 1 },
    (_, i) => turns.filter((t) => Math.min(t, MAX_TURNS + 1) === i + 1).length,
  );

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

/** The stats for a team's finished games, as they stand on `today` (the team's own date). */
export function teamStats(games: readonly GameSummary[], today: IsoDate): TeamStats {
  const sorted = [...games].sort((a, b) => a.date.localeCompare(b.date));
  const wins = sorted.filter((g) => g.result === 'won');

  const wonOn = new Set(wins.map((g) => g.date));
  let longestStreak = 0;
  let run = 0;
  let previous: IsoDate | null = null;
  for (const g of wins) {
    run = previous !== null && addDays(previous, 1) === g.date ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    previous = g.date;
  }
  // Today may not be played yet, so a streak through yesterday still stands.
  let day = wonOn.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (wonOn.has(day)) {
    streak++;
    day = addDays(day, -1);
  }

  let bestHintOn: IsoDate | null = null;
  let most = 0;
  for (const g of sorted) {
    if (!g.best || g.best.steps <= most) continue;
    most = g.best.steps;
    bestHintOn = g.date;
  }

  const player = (seat: Seat): PlayerStats => {
    const solved = sorted.filter((g) => g.solvedOn[seat] !== null);
    const solvedOn = solved.map((g) => g.solvedOn[seat] ?? 0);
    return {
      played: sorted.length,
      solved: solved.length,
      averageSolvedOn: mean(solvedOn),
      solvedOn: countTurns(solvedOn),
      firstTry: solved.filter((g) => g.misses[seat] === 0).length,
      bestHints: sorted.filter((g) => g.best?.seat === seat).length,
      // Nobody can hint once their partner has solved, so every hint came before.
      oneHintSolves: solved.filter((g) => g.hints[partnerOf(seat)] === 1).length,
    };
  };

  return {
    pair: {
      played: sorted.length,
      won: wins.length,
      streak,
      longestStreak,
      averageTurns: mean(wins.map((g) => g.turns)),
      distribution: countTurns(wins.map((g) => g.turns)),
    },
    players: { 1: player(1), 2: player(2) },
    latest: sorted.at(-1) ?? null,
    bestHintOn,
  };
}
