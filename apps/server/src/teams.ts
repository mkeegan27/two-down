/**
 * What a 2 Down team keeps on top of the pair itself (`PairRecord`): the hint
 * it opened with, its extra games, and a practice game's puzzle. Pure functions
 * over the record the Team Durable Object stores.
 */

import {
  FREE_EXTRAS,
  addDays,
  partnerOf,
  type GameSummary,
  type IsoDate,
  type PastGame,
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
import { dayKey, ownKey, type PuzzleKey } from './words.ts';

/** One of a pair's extra games. Its number is its place in the team's list, from 1. */
export interface ExtraGame {
  /** Its puzzle, by index into the pool of extra games. */
  puzzle: number;
  /** The day it started. It has no deadline. */
  date: IsoDate;
  /** Who started it, and so goes first. */
  by: Seat;
  over?: true;
  /**
   * The game an invite opened with, or one that came from another invite
   * between the same two people. It counts toward stats, like the day's game,
   * and not toward the free ones.
   */
  invite?: true;
  /** Set on a day's puzzle that came from another team. It has no `puzzle` number. */
  day?: IsoDate;
  /** The game this was on the team it came from, which is what the players' lists know it as. */
  from?: string;
}

/** What a pair plays on one day. */
export interface DayGame {
  puzzle: PuzzleKey;
  /** Set when it isn't the day that says who goes first. */
  first?: Seat;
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
   * until the partner joins. Without `game` it's from before invites had words
   * of their own, and is for that day's puzzle (see `roomDay`).
   */
  opening?: {
    date: IsoDate;
    hint: NonNullable<TeamInfo['hint']>;
    length: number;
    /** The extra game it's in. */
    game?: number;
  };
  /**
   * Whose list of puzzles goes with each seat (see player.ts). Missing on a
   * team from before there were any, until that player's phone next asks for something.
   */
  players?: Partial<Record<Seat, string>>;
  /** What the pair plays on each of the last few days, once either has opened it. */
  days?: Record<IsoDate, DayGame>;
  /** The two were on a team already, so this one's games are there now, since `at`. */
  moved?: { team: string; flip: boolean; at?: number };
  /** Every extra game this pair has started, oldest first. Only the last can still be going. */
  extras?: ExtraGame[];
  /**
   * Seats whose player has taken a turn with a choice between a hint and a guess, so no turn is
   * explained to them again. Missing on a team from before this was kept (see `forSeat` in objects.ts).
   */
  knowTurns?: Seat[];
  /** The lab games this pair has opened, by name, so their rooms are tidied like the rest. */
  lab?: string[];
  /** The extra puzzles each player had been given, on a team from before players had lists. */
  seen?: Partial<Record<Seat, number[]>>;
}

export function createTeam({
  practice,
  opening,
  extras,
  players,
  ...options
}: Parameters<typeof createPair>[0] &
  Pick<TeamRecord, 'practice' | 'opening' | 'extras' | 'players'>): TeamRecord {
  return {
    ...(practice && { practice }),
    ...(opening && { opening }),
    ...(extras && { extras }),
    ...(players && { players }),
    days: {},
    knowTurns: [],
    version: 1,
    ...createPair(options),
  };
}

/** Claims the invited seat, as for any pair, and settles which game the team plays first. */
export function claimSeat(
  team: TeamRecord,
  {
    today,
    player,
    ...options
  }: Parameters<typeof claimPairSeat>[1] & { today: IsoDate; player?: string },
): { team: TeamRecord; seat: Seat } | null {
  const claimed = claimPairSeat(team, options);
  if (!claimed) return null;
  const { seat } = claimed;
  const { opening, ...rest } = claimed.team;
  // Joined the day the hint was for: from here on it's a daily game like any other.
  const late = opening && opening.game === undefined && opening.date !== today;
  // The game in the invite is played from the day it's opened, whenever it was sent.
  const extras = opening?.game
    ? rest.extras?.map((g, i) => (i + 1 === opening.game ? { ...g, date: today } : g))
    : undefined;
  // A seat that's moving to a new phone brings its puzzles along (`seatMoved` in objects.ts).
  const joining = team.seats[seat] === null && player !== undefined;
  return {
    seat,
    team: {
      ...rest,
      ...(late && { opening }),
      ...(extras && { extras }),
      ...(joining && { players: { ...team.players, [seat]: player } }),
    },
  };
}

/**
 * Takes a player off the team, along with whose list goes with their seat. The
 * games stay, for the partner.
 */
export function withoutPlayer(team: TeamRecord, seat: Seat): TeamRecord {
  const other = partnerOf(seat);
  const next = withoutPairPlayer(team, seat);
  const player = team.players?.[other];
  return {
    ...next,
    ...(team.players && { players: player ? { [other]: player } : {} }),
    ...(team.knowTurns && { knowTurns: team.knowTurns.filter((s) => s !== seat) }),
    ...(team.seen && { seen: { [other]: team.seen[other] ?? [] } }),
  };
}

/**
 * Notes that the players in `seats` know how turns go. Not on a team where that was never noted:
 * its earlier games are gone through first (`forSeat`), and this one will be among them.
 */
export function withKnownTurns(team: TeamRecord, seats: readonly Seat[]): TeamRecord {
  const known = team.knowTurns;
  const more = seats.filter((s) => !known?.includes(s));
  return known && more.length > 0 ? { ...team, knowTurns: [...known, ...more] } : team;
}

/** Who has played, going by the games a team has finished: for one from before that was noted. */
export function seatsThatPlayed(team: TeamRecord, games: Iterable<GameSummary>): Seat[] {
  const all = [...games];
  // The one an invite opened with is among the summaries.
  const extra = team.extras?.some((g) => g.over && !g.invite) ?? false;
  return ([1, 2] as const).filter(
    (seat) =>
      team.seats[seat] !== null &&
      (extra ||
        all.some((g) => g.hints[seat] > 0 || g.misses[seat] > 0 || g.solvedOn[seat] !== null)),
  );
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
  if (!opening || opening.game !== undefined) return today;
  return opening.date >= addDays(today, -1) ? opening.date : today;
}

/** The hint waiting in the team's invite, until the partner joins. */
export function waitingHint(team: TeamRecord, today: IsoDate): TeamRecord['opening'] | null {
  const { opening } = team;
  if (opening?.game !== undefined) return paired(team) ? null : opening;
  return opening && !paired(team) && roomDay(team, today) === opening.date ? opening : null;
}

/** The number of the extra game being played, the latest one if there are two, or null. */
export function openExtra(team: TeamRecord): number | null {
  const last = team.extras?.findLastIndex((g) => !g.over) ?? -1;
  return last < 0 ? null : last + 1;
}

/** The number of every extra game that isn't over. */
export const openExtras = (team: TeamRecord): number[] =>
  (team.extras ?? []).flatMap((g, i) => (g.over ? [] : [i + 1]));

/** How many more extra games the pair can start. */
export const extrasLeft = (team: TeamRecord) =>
  Math.max(0, FREE_EXTRAS - (team.extras ?? []).filter((g) => !g.invite).length);

/** Which puzzle an extra game is on. */
export const extraKey = (game: ExtraGame): PuzzleKey =>
  game.day === undefined ? ownKey(game.puzzle) : dayKey(game.day);

/** Puts a game at the end of the pair's extra games. */
export const withExtra = (team: TeamRecord, game: ExtraGame): TeamRecord => ({
  ...team,
  extras: [...(team.extras ?? []), game],
});

/** Changes extra game `n`. */
export const changeExtra = (
  team: TeamRecord,
  n: number,
  change: Partial<ExtraGame>,
): TeamRecord => ({
  ...team,
  extras: team.extras?.map((g, i) => (i === n - 1 ? { ...g, ...change } : g)) ?? [],
});

/** Marks extra game `n` as over, so the pair can start another. */
export const finishExtra = (team: TeamRecord, n: number) => changeExtra(team, n, { over: true });

/** Notes what the pair plays on `date`. Only yesterday's can still be finished, so older ones go. */
export function withDay(team: TeamRecord, date: IsoDate, game: DayGame): TeamRecord {
  const kept = Object.entries(team.days ?? {}).filter(([d]) => d >= addDays(date, -2));
  return { ...team, days: { ...Object.fromEntries(kept), [date]: game } };
}

/** How many finished games a phone is sent at a time. Each one's room is asked for it. */
export const PAGE_OF_GAMES = 20;

/**
 * A page of the pair's finished games, newest first, from the one after `after`.
 * `days` are the dates of the days' own games they've finished. On one day,
 * the extra games came after the day's, and the one an invite opened with before it.
 */
export function finishedGames(
  team: TeamRecord,
  days: readonly IsoDate[],
  after: string | null,
): { games: Omit<PastGame, 'view'>[]; more: string | null } {
  const extras = (team.extras ?? []).flatMap(({ date, over, invite }, i) =>
    over
      ? [{ id: `extra-${i + 1}`, date, extra: i + 1, ...(invite && { invite: true as const }) }]
      : [],
  );
  const order = (g: Omit<PastGame, 'view'>) => (g.invite ? -1 : g.extra === undefined ? 0 : 1);
  const all: Omit<PastGame, 'view'>[] = [...days.map((date) => ({ id: date, date })), ...extras];
  all.sort(
    (a, b) =>
      b.date.localeCompare(a.date) || order(b) - order(a) || (b.extra ?? 0) - (a.extra ?? 0),
  );
  const from = after === null ? 0 : all.findIndex((g) => g.id === after) + 1;
  const games = all.slice(from, from + PAGE_OF_GAMES);
  const isLast = from + games.length >= all.length;
  return { games, more: isLast ? null : (games.at(-1)?.id ?? null) };
}
