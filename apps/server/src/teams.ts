/**
 * What a 2 Down team keeps on top of the pair itself (`PairRecord`): the hint
 * it opened with, its extra games, and a practice game's puzzle. Pure functions
 * over the record the Team Durable Object stores.
 */

import {
  FREE_EXTRAS,
  addDays,
  partnerOf,
  type IsoDate,
  type Seat,
  type TeamInfo,
} from '@two-down/game';
import {
  claimSeat as claimPairSeat,
  createPair,
  paired,
  withoutPlayer as withoutPairPlayer,
  type PairRecord,
} from '@two-down/pair/server';

/** One of a pair's extra games. Its number is its place in the team's list, from 1. */
export interface ExtraGame {
  /** Its puzzle, by index into the pool of extra games. */
  puzzle: number;
  /** The day it started. It has no deadline. */
  date: IsoDate;
  /** Who started it, and so goes first. */
  by: Seat;
  over?: true;
}

export interface TeamRecord extends PairRecord {
  version: 1;
  /**
   * Set on a practice game: a team of its own, for one game, on a puzzle
   * from the practice pool. `date` is the day it started, which names its room.
   */
  practice?: { puzzle: number; date: string };
  /**
   * Set when the team started with a hint: the day it was played, the hint
   * itself, for the invite to show, and how long the word it's for is. Kept
   * only while it decides which day the team plays (see `roomDay`).
   */
  opening?: { date: IsoDate; hint: NonNullable<TeamInfo['hint']>; length: number };
  /** Every extra game this pair has started, oldest first. Only the last can still be going. */
  extras?: ExtraGame[];
  /**
   * The extra puzzles each player has been given, here or on another team
   * their phone is on, so playing with two partners never repeats one.
   */
  seen?: Partial<Record<Seat, number[]>>;
}

export function createTeam({
  practice,
  opening,
  ...options
}: Parameters<typeof createPair>[0] & Pick<TeamRecord, 'practice' | 'opening'>): TeamRecord {
  return {
    ...(practice && { practice }),
    ...(opening && { opening }),
    version: 1,
    ...createPair(options),
  };
}

/** Claims the invited seat, as for any pair, and settles which day the team plays first. */
export function claimSeat(
  team: TeamRecord,
  { today, ...options }: Parameters<typeof claimPairSeat>[1] & { today: IsoDate },
): { team: TeamRecord; seat: Seat } | null {
  const claimed = claimPairSeat(team, options);
  if (!claimed) return null;
  // Joined the day the hint was for: from here on it's a daily game like any other.
  const { opening, ...rest } = claimed.team;
  const late = opening && opening.date !== today;
  return { seat: claimed.seat, team: { ...rest, ...(late && { opening }) } };
}

/**
 * Takes a player off the team, along with the extra puzzles they've had. The
 * games stay, for the partner.
 */
export function withoutPlayer(team: TeamRecord, seat: Seat): TeamRecord {
  const other = partnerOf(seat);
  const next = withoutPairPlayer(team, seat);
  return team.seen ? { ...next, seen: { [other]: team.seen[other] ?? [] } } : next;
}

/** Drops the opening hint once its game is finished, so the team moves on to today's. */
export function finishOpening(team: TeamRecord, date: IsoDate): TeamRecord {
  if (team.opening?.date !== date) return team;
  const next = { ...team };
  delete next.opening;
  return next;
}

/**
 * The day whose game room a team plays in now: today, or a practice game's own
 * day. An invite sent in the evening may be opened the next morning, so a hint
 * sent with it keeps its day through the next one, or until that game is done.
 */
export function roomDay(team: TeamRecord, today: IsoDate): IsoDate {
  if (team.practice) return team.practice.date;
  const { opening } = team;
  return opening && opening.date >= addDays(today, -1) ? opening.date : today;
}

/** The hint waiting in the team's invite, until the partner joins or its day has passed. */
export function waitingHint(team: TeamRecord, today: IsoDate): TeamRecord['opening'] | null {
  const { opening } = team;
  return opening && !paired(team) && roomDay(team, today) === opening.date ? opening : null;
}

/** The number of the extra game being played, or null. */
export function openExtra(team: TeamRecord): number | null {
  const last = team.extras?.at(-1);
  return last && !last.over ? (team.extras?.length ?? null) : null;
}

/** How many more extra games the pair can start. */
export const extrasLeft = (team: TeamRecord) =>
  Math.max(0, FREE_EXTRAS - (team.extras?.length ?? 0));

/** Adds extra puzzles `seat` has been given on other teams. The same team if none are new. */
export function withSeen(team: TeamRecord, seat: Seat, puzzles: readonly number[]): TeamRecord {
  const known = team.seen?.[seat] ?? [];
  const all = [...new Set([...known, ...puzzles])];
  return all.length === known.length ? team : { ...team, seen: { ...team.seen, [seat]: all } };
}

/**
 * Starts the pair's next extra game, on a puzzle neither has been given, or
 * keeps the one that's going. Null if they've had them all or aren't a pair.
 */
export function startExtra(
  team: TeamRecord,
  by: Seat,
  { date, size }: { date: IsoDate; size: number },
): TeamRecord | null {
  if (!paired(team) || team.practice || size < 1) return null;
  if (openExtra(team) !== null) return team;
  if (extrasLeft(team) === 0) return null;
  const puzzle = pickExtra(team, size);
  const next = { ...team, extras: [...(team.extras ?? []), { puzzle, date, by }] };
  return withSeen(withSeen(next, 1, [puzzle]), 2, [puzzle]);
}

/**
 * The first puzzle neither player has been given, looking from a spot in the
 * pool set by the team's id. Teams start in different spots because a player
 * can have a game waiting that their phone hasn't heard about yet.
 */
function pickExtra(team: TeamRecord, size: number): number {
  let from = 0;
  for (const ch of team.id) from = (from * 31 + ch.charCodeAt(0)) % size;
  const seen = new Set([...(team.seen?.[1] ?? []), ...(team.seen?.[2] ?? [])]);
  for (let step = 0; step < size; step++) {
    const index = (from + step) % size;
    if (!seen.has(index)) return index;
  }
  return from;
}

/** Marks extra game `n` as over, so the pair can start another. */
export function finishExtra(team: TeamRecord, n: number): TeamRecord {
  return {
    ...team,
    extras: team.extras?.map((g, i) => (i === n - 1 ? { ...g, over: true as const } : g)) ?? [],
  };
}
