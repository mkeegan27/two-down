/**
 * The funnel on the metrics page: of the people who open the site for the
 * first time, how many start a game, play with a partner, finish, and come back.
 *
 * Someone who only looks is one more in a count for the day, with nothing to
 * say who they are. Once they start or join a game, they have a row under the
 * same random number as their list of puzzles: the furthest they've got, and
 * never a name or a word. People from before there was a funnel aren't in it.
 *
 * Pure functions over those rows, so the arithmetic is tested without a runtime.
 */

import { addDays, type IsoDate } from '@two-down/game';
import type { Share } from './metrics.ts';

/** How many people first opened the site on a day, on an invite or not. */
export interface LandedRow {
  date: IsoDate;
  invited: 0 | 1;
  people: number;
}

/** Someone who opened the site for the first time and went on to start or join a game. */
export interface VisitorRow {
  player: string;
  /** The day they first opened the site. */
  landed: IsoDate;
  /** Whether that was from an invite. */
  invited: 0 | 1;
  /** Has been on a team with someone else on it. */
  joined: 0 | 1;
  /** Has taken two turns in one game. */
  turns: 0 | 1;
  /** The day they first finished a game. */
  finished: IsoDate | null;
  /** Opened the site exactly one day after that, and exactly seven. */
  nextDay: 0 | 1;
  weekLater: 0 | 1;
}

/** Something players on a team have just done, on `date` where the team is. */
export interface Reached {
  players: string[];
  step: 'joined' | 'turns' | 'finished';
  date: IsoDate;
}

export const newVisitor = (
  player: string,
  landed: IsoDate,
  invited: 0 | 1,
  joined: 0 | 1,
): VisitorRow => ({
  player,
  landed,
  invited,
  joined,
  turns: 0,
  finished: null,
  nextDay: 0,
  weekLater: 0,
});

/** Their row once they've reached a step. The same row if that's nothing new. */
export function reach(row: VisitorRow, { step, date }: Omit<Reached, 'players'>): VisitorRow {
  if (row[step]) return row;
  return { ...row, [step]: step === 'finished' ? date : 1 };
}

/** Their row once they've opened the site on `date`. The same row if that's nothing new. */
export function cameBackOn(row: VisitorRow, date: IsoDate): VisitorRow {
  if (!row.finished) return row;
  if (!row.nextDay && date === addDays(row.finished, 1)) return { ...row, nextDay: 1 };
  if (!row.weekLater && date === addDays(row.finished, 7)) return { ...row, weekLater: 1 };
  return row;
}

/** One row for two that turned out to be one person: how they first came, and the furthest either got. */
export function oneVisitor(player: string, a: VisitorRow, b: VisitorRow): VisitorRow {
  const [first, second] = a.landed <= b.landed ? [a, b] : [b, a];
  const either = (key: 'joined' | 'turns' | 'nextDay' | 'weekLater') =>
    first[key] || second[key] ? 1 : 0;
  const finished = [a.finished, b.finished].filter((d) => d !== null).sort();
  return {
    player,
    landed: first.landed,
    invited: first.invited,
    joined: either('joined'),
    turns: either('turns'),
    finished: finished[0] ?? null,
    nextDay: either('nextDay'),
    weekLater: either('weekLater'),
  };
}

export interface Funnel {
  landed: number;
  /** Each of these is out of the step before it. */
  started: Share;
  joined: Share;
  turns: Share;
  finished: Share;
  /** Out of those who finished a game, once that day is over. One isn't a step toward the other. */
  nextDay: Share;
  weekLater: Share;
}

export interface FunnelReport {
  /** People who came by themselves, and people whose first visit was an invite. */
  own: Funnel;
  invited: Funnel;
}

export function funnelReport(
  landed: readonly LandedRow[],
  visitors: readonly VisitorRow[],
  today: IsoDate,
): FunnelReport {
  const group = (invited: 0 | 1) =>
    funnel(
      landed.filter((r) => r.invited === invited).reduce((sum, r) => sum + r.people, 0),
      visitors.filter((v) => v.invited === invited),
      today,
    );
  return { own: group(0), invited: group(1) };
}

function funnel(landed: number, visitors: readonly VisitorRow[], today: IsoDate): Funnel {
  // Whoever got further has been through the steps before, even if a count went missing.
  const finished = visitors.filter((v) => v.finished);
  const turns = visitors.filter((v) => v.turns || v.finished).length;
  const joined = visitors.filter((v) => v.joined || v.turns || v.finished).length;
  const back = (key: 'nextDay' | 'weekLater', after: number): Share => {
    const due = finished.filter((v) => v.finished && addDays(v.finished, after) < today);
    return { count: due.filter((v) => v[key]).length, of: due.length };
  };
  return {
    landed,
    started: { count: visitors.length, of: landed },
    joined: { count: joined, of: visitors.length },
    turns: { count: turns, of: joined },
    finished: { count: finished.length, of: turns },
    nextDay: back('nextDay', 1),
    weekLater: back('weekLater', 7),
  };
}
