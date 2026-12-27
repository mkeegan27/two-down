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
 * Down to one, the solo game, has a row per player per day, under the same
 * random number as their scores. So do games with the bot, which stay out of
 * every number about pairs.
 *
 * The funnel, from a first visit to coming back, has rows of its own (see funnel.ts).
 *
 * Pure functions over those rows, so the arithmetic is tested without a runtime.
 */

import { addDays, type GameSummary, type IsoDate } from '@two-down/game';
import { funnelReport, type FunnelReport, type LandedRow, type VisitorRow } from './funnel.ts';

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

/** A player's day in Down to one. */
export interface SoloRow {
  player: string;
  date: IsoDate;
  /** Gave a hint. */
  played: 0 | 1;
  /** Words cleared for the first time, and how many of those took one hint. */
  cleared: number;
  inOne: number;
}

export interface SoloMetrics {
  /** People who've given a hint. */
  people: number;
  playedToday: number;
  playedThisWeek: number;
  /** As for pairs. */
  nextDay: Share;
  weekLater: Share;
  /** People who've played on any later day, of those whose first day is over. */
  anotherDay: Share;
  /** People who've cleared a word, of everyone who's given a hint. */
  clearedAny: Share;
  /** Mean words cleared per person per day they played, or null before anyone has. */
  wordsPerDay: number | null;
  /** Words cleared in one hint, of all those cleared. */
  inOne: Share;
  /** The last two weeks, newest first. */
  days: SoloDay[];
}

export interface SoloDay {
  date: IsoDate;
  newPeople: number;
  played: number;
  cleared: number;
}

/** A player's day of games with the bot. A game may start on one day and finish on another. */
export interface BotRow {
  player: string;
  date: IsoDate;
  /** Games the player made a first move in, and games that ended after one. */
  started: number;
  finished: number;
  /** Games where both words were solved, and the turns those took in all. */
  solved: number;
  turns: number;
}

export interface BotMetrics {
  /** People who've made a move in one. */
  people: number;
  playedToday: number;
  playedThisWeek: number;
  /** As for pairs. */
  nextDay: Share;
  /** People who've played on any later day, of those whose first day is over. */
  anotherDay: Share;
  started: number;
  finished: number;
  /** Of the games finished. */
  solved: Share;
  /** Mean turns over the games solved, or null before the first. */
  averageTurns: number | null;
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
  funnel: FunnelReport;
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
  solo: SoloMetrics;
  bot: BotMetrics;
  /** The last two weeks, newest first. */
  days: DayMetrics[];
}

const DAYS_SHOWN = 14;

/** Something about each of the last two weeks' days, newest first. */
const lastDays = <T>(today: IsoDate, about: (date: IsoDate) => T): T[] =>
  Array.from({ length: DAYS_SHOWN }, (_, i) => about(addDays(today, -i)));

const firstOf = (dates: Iterable<IsoDate>) => [...dates].reduce((a, b) => (a < b ? a : b));

/** Which days each pair or player played on. */
function datesBy(rows: readonly { who: string; date: IsoDate }[]): Map<string, Set<IsoDate>> {
  const dates = new Map<string, Set<IsoDate>>();
  for (const { who, date } of rows) dates.set(who, (dates.get(who) ?? new Set()).add(date));
  return dates;
}

/** How many played exactly `after` days after their first, of those for whom that day is over. */
function cameBack(played: Map<string, Set<IsoDate>>, after: number, today: IsoDate): Share {
  const share = { count: 0, of: 0 };
  for (const dates of played.values()) {
    const day = addDays(firstOf(dates), after);
    if (day >= today) continue;
    share.of++;
    if (dates.has(day)) share.count++;
  }
  return share;
}

export function metricsReport(
  pairs: readonly PairRow[],
  games: readonly GameRow[],
  today: IsoDate,
  extras: readonly ExtraRow[] = [],
  solo: readonly SoloRow[] = [],
  landed: readonly LandedRow[] = [],
  visitors: readonly VisitorRow[] = [],
  bot: readonly BotRow[] = [],
): MetricsReport {
  const weekStart = addDays(today, -6);
  const inWeek = (date: IsoDate) => date >= weekStart && date <= today;

  const byTeam = datesBy(games.map(({ team, date }) => ({ who: team, date })));

  const past = games.filter((g) => g.date < today);
  const finished = games.filter((g) => g.result !== null);
  const solved = finished.filter((g) => g.result === 'won');
  const solvedTurns = solved.reduce((sum, g) => sum + (g.turns ?? 0), 0);

  return {
    funnel: funnelReport(landed, visitors, today),
    pairs: pairs.length,
    newThisWeek: pairs.filter((p) => inWeek(p.paired)).length,
    playedToday: games.filter((g) => g.date === today).length,
    playedThisWeek: new Set(games.filter((g) => inWeek(g.date)).map((g) => g.team)).size,
    nextDay: cameBack(byTeam, 1, today),
    weekLater: cameBack(byTeam, 7, today),
    finished: { count: past.filter((g) => g.result !== null).length, of: past.length },
    solved: { count: solved.length, of: finished.length },
    averageTurns: solved.length === 0 ? null : solvedTurns / solved.length,
    extras: extraMetrics(extras),
    solo: soloMetrics(solo, today),
    bot: botMetrics(bot, today),
    days: lastDays(today, (date) => {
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

/** How many people there are, and how many of them play now and came back. */
function playing(people: Map<string, Set<IsoDate>>, today: IsoDate) {
  const weekStart = addDays(today, -6);
  const count = (test: (dates: IsoDate[]) => boolean) =>
    [...people.values()].filter((dates) => test([...dates])).length;
  return {
    people: people.size,
    playedToday: count((dates) => dates.includes(today)),
    playedThisWeek: count((dates) => dates.some((d) => d >= weekStart && d <= today)),
    nextDay: cameBack(people, 1, today),
    anotherDay: {
      count: count((dates) => dates.length > 1 && firstOf(dates) < today),
      of: count((dates) => firstOf(dates) < today),
    },
  };
}

function botMetrics(rows: readonly BotRow[], today: IsoDate): BotMetrics {
  const people = datesBy(rows.map(({ player, date }) => ({ who: player, date })));
  const sum = (key: 'started' | 'finished' | 'solved' | 'turns') =>
    rows.reduce((total, r) => total + r[key], 0);
  const solved = sum('solved');
  return {
    ...playing(people, today),
    started: sum('started'),
    finished: sum('finished'),
    solved: { count: solved, of: sum('finished') },
    averageTurns: solved === 0 ? null : sum('turns') / solved,
  };
}

function soloMetrics(rows: readonly SoloRow[], today: IsoDate): SoloMetrics {
  const played = rows.filter((r) => r.played);
  const people = datesBy(played.map(({ player, date }) => ({ who: player, date })));
  const sum = (key: 'cleared' | 'inOne') => rows.reduce((total, r) => total + r[key], 0);
  const cleared = sum('cleared');
  const firstDays = [...people.values()].map(firstOf);
  return {
    ...playing(people, today),
    weekLater: cameBack(people, 7, today),
    clearedAny: {
      count: new Set(played.filter((r) => r.cleared).map((r) => r.player)).size,
      of: people.size,
    },
    wordsPerDay: played.length === 0 ? null : cleared / played.length,
    inOne: { count: sum('inOne'), of: cleared },
    days: lastDays(today, (date) => {
      const onDay = played.filter((r) => r.date === date);
      return {
        date,
        newPeople: firstDays.filter((d) => d === date).length,
        played: onDay.length,
        cleared: onDay.reduce((total, r) => total + r.cleared, 0),
      };
    }),
  };
}
