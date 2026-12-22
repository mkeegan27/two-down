/**
 * Metrics: how many pairs play, whether they come back, and how games go.
 * One row per pair per day, kept by the Metrics Durable Object and fed by
 * each Team. A row holds a team id, a date and how the game went: never a
 * name or a word. Practice games and one-phone games aren't counted.
 *
 * Extra games have rows of their own: one per game, saying which of the two
 * players has taken a turn in it and whether it's finished. They stay out of
 * every number about the daily.
 *
 * Pure functions over those rows, so the arithmetic is tested without a runtime.
 */

import { addDays, type GameSummary, type IsoDate } from '@two-down/game';

/** A pair and the day (its own local date) it was made. */
export interface PairRow {
  team: string;
  paired: IsoDate;
}

/** A pair's game on one day. `turns` and `result` are null until it's finished. */
export interface GameRow {
  team: string;
  date: IsoDate;
  turns: number | null;
  result: GameSummary['result'] | null;
}

/** A pair's extra game `n`: who has taken a turn in it, by seat, and whether it's over. */
export interface ExtraRow {
  team: string;
  n: number;
  played1: 0 | 1;
  played2: 0 | 1;
  finished: 0 | 1;
}

/** Who has tried extra games, and how many games that made. */
export interface ExtraMetrics {
  /** Players who've taken a turn in one. Someone on two teams counts on each. */
  people: number;
  pairs: number;
  /** Games with at least one turn. */
  games: number;
  finished: number;
}

/** `count` out of `of`; the page shows both, since a percentage of a few pairs misleads. */
export interface Share {
  count: number;
  of: number;
}

export interface DayMetrics {
  date: IsoDate;
  newPairs: number;
  played: number;
  solved: number;
}

export interface MetricsReport {
  pairs: number;
  newThisWeek: number;
  playedToday: number;
  playedThisWeek: number;
  /** Pairs who played again the day after their first game, of those whose next day is over. */
  nextDay: Share;
  /** The same for exactly a week after their first game. */
  weekLater: Share;
  /** Games finished, of those started before today: today's may still be going. */
  finished: Share;
  /** Games where both words were solved, of those finished. */
  solved: Share;
  /** Mean turns over the games solved, or null before the first. */
  averageTurns: number | null;
  extras: ExtraMetrics;
  /** The last two weeks, newest first. */
  days: DayMetrics[];
}

const DAYS_SHOWN = 14;

export function metricsReport(
  pairs: readonly PairRow[],
  games: readonly GameRow[],
  today: IsoDate,
  extras: readonly ExtraRow[] = [],
): MetricsReport {
  const weekStart = addDays(today, -6);
  const inWeek = (date: IsoDate) => date >= weekStart && date <= today;

  const datesByTeam = new Map<string, Set<IsoDate>>();
  for (const { team, date } of games) {
    const dates = datesByTeam.get(team) ?? new Set();
    datesByTeam.set(team, dates.add(date));
  }
  const cameBack = (after: number): Share => {
    const share = { count: 0, of: 0 };
    for (const dates of datesByTeam.values()) {
      const first = [...dates].reduce((a, b) => (a < b ? a : b));
      const day = addDays(first, after);
      if (day >= today) continue;
      share.of++;
      if (dates.has(day)) share.count++;
    }
    return share;
  };

  const past = games.filter((g) => g.date < today);
  const finished = games.filter((g) => g.result !== null);
  const solved = finished.filter((g) => g.result === 'won');
  const solvedTurns = solved.reduce((sum, g) => sum + (g.turns ?? 0), 0);

  return {
    pairs: pairs.length,
    newThisWeek: pairs.filter((p) => inWeek(p.paired)).length,
    playedToday: games.filter((g) => g.date === today).length,
    playedThisWeek: new Set(games.filter((g) => inWeek(g.date)).map((g) => g.team)).size,
    nextDay: cameBack(1),
    weekLater: cameBack(7),
    finished: { count: past.filter((g) => g.result !== null).length, of: past.length },
    solved: { count: solved.length, of: finished.length },
    averageTurns: solved.length === 0 ? null : solvedTurns / solved.length,
    extras: extraMetrics(extras),
    days: Array.from({ length: DAYS_SHOWN }, (_, i) => {
      const date = addDays(today, -i);
      const played = games.filter((g) => g.date === date);
      return {
        date,
        newPairs: pairs.filter((p) => p.paired === date).length,
        played: played.length,
        solved: played.filter((g) => g.result === 'won').length,
      };
    }),
  };
}

function extraMetrics(rows: readonly ExtraRow[]): ExtraMetrics {
  const played = rows.filter((r) => r.played1 || r.played2);
  const people = new Set(
    played.flatMap((r) => [
      ...(r.played1 ? [`${r.team}:1`] : []),
      ...(r.played2 ? [`${r.team}:2`] : []),
    ]),
  );
  return {
    people: people.size,
    pairs: new Set(played.map((r) => r.team)).size,
    games: played.length,
    finished: played.filter((r) => r.finished).length,
  };
}
