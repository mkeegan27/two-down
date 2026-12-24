/**
 * Lifetime stats: each finished game boiled down to a few numbers, and the
 * totals for the pair and for each player. Like the share card, a summary
 * never holds a letter of the puzzle, so it's safe to keep forever.
 *
 * The pair wins or loses together, so streaks and the turn chart are the
 * pair's. Each player solves their own word, so "solved", "solved on turn"
 * and "first try" are each player's. Hints are each player's too, and count
 * for whoever gave them.
 */

import { type IsoDate, addDays } from '@two-down/pair';
import { bestHint } from './best-hint.ts';
import { countsAsTurn, gameStatus, type Progress } from './game.ts';
import { MAX_TURNS, type Seat } from './index.ts';

/** What one player's hints showed, in one game or over many. */
export interface HintTally {
  /** Games where they gave the best hint: 0 or 1 in a single game. */
  best: number;
  /** Letters shown in the right spot. A letter shown again in a later hint counts again. */
  rightSpot: number;
  /** Letters shown to be in the word, but in another spot. */
  inWord: number;
  /** Hints with every letter in the word. */
  allIn: number;
}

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
  /** What each seat's hints showed. Missing from games summed up before this was kept. */
  shown?: Record<Seat, HintTally>;
}

const noHints = (): HintTally => ({ best: 0, rightSpot: 0, inWord: 0, allIn: 0 });

/** What each seat's hints showed over one game. */
function tallyHints(turns: Progress['turns']): Record<Seat, HintTally> {
  const shown: Record<Seat, HintTally> = { 1: noHints(), 2: noHints() };
  for (const turn of turns) {
    if (turn.kind !== 'hint') continue;
    const tally = shown[turn.seat];
    tally.rightSpot += turn.colors.filter((c) => c === 'green').length;
    tally.inWord += turn.colors.filter((c) => c === 'yellow').length;
    if (turn.colors.every((c) => c !== 'grey')) tally.allIn++;
  }
  const best = bestHint(turns);
  if (best) shown[best.hint.seat].best = 1;
  return shown;
}

/** A finished game's summary, or null while it's still being played. */
export function summarize(date: IsoDate, game: Progress, gaveUp: boolean): GameSummary | null {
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
  return {
    date,
    result: status === 'won' ? 'won' : status === 'lost' ? 'lost' : 'revealed',
    turns: counted.length,
    solvedOn,
    misses,
    hints,
    shown: tallyHints(game.turns),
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
   * the last entry counts every win past the cap.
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
  /** Words solved without a wrong guess. */
  firstTry: number;
  /** What the hints they gave showed their partner. */
  hints: HintTally;
}

export interface TeamStats {
  pair: PairStats;
  players: Record<Seat, PlayerStats>;
  /** The most recent finished game, so a chart can mark it. */
  latest: GameSummary | null;
}

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

/** The stats for a team's finished games, as they stand on `today` (the team's own date). */
export function teamStats(games: readonly GameSummary[], today: IsoDate): TeamStats {
  const sorted = [...games].sort((a, b) => a.date.localeCompare(b.date));
  const wins = sorted.filter((g) => g.result === 'won');

  const distribution = Array.from(
    { length: MAX_TURNS + 1 },
    (_, i) => wins.filter((g) => Math.min(g.turns, MAX_TURNS + 1) === i + 1).length,
  );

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

  const player = (seat: Seat): PlayerStats => {
    const solved = sorted.filter((g) => g.solvedOn[seat] !== null);
    return {
      played: sorted.length,
      solved: solved.length,
      averageSolvedOn: mean(solved.map((g) => g.solvedOn[seat] ?? 0)),
      firstTry: solved.filter((g) => g.misses[seat] === 0).length,
      hints: sorted.reduce((sum, { shown }) => {
        const one = shown?.[seat] ?? noHints();
        return {
          best: sum.best + one.best,
          rightSpot: sum.rightSpot + one.rightSpot,
          inWord: sum.inWord + one.inWord,
          allIn: sum.allIn + one.allIn,
        };
      }, noHints()),
    };
  };

  return {
    pair: {
      played: sorted.length,
      won: wins.length,
      streak,
      longestStreak,
      averageTurns: mean(wins.map((g) => g.turns)),
      distribution,
    },
    players: { 1: player(1), 2: player(2) },
    latest: sorted.at(-1) ?? null,
  };
}
