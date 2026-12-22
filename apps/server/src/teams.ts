/**
 * A team: two seats, the team's time zone, and at most one open join link.
 * Pure functions over the record the Team Durable Object stores, so the
 * pairing rules are tested without a runtime.
 *
 * Seat 1 starts the team and gets a link for seat 2. Once both are taken,
 * either player can make a fresh link for the other's seat, for a new phone;
 * claiming it replaces that seat's token, so the old phone is signed out.
 */

import {
  FREE_EXTRAS,
  addDays,
  partnerOf,
  type IsoDate,
  type Seat,
  type TeamInfo,
} from '@two-down/game';
import { INVITE_TTL_MS, sameString } from './auth.ts';
import type { PushSubscriber } from './push.ts';

export interface SeatRecord {
  name: string;
  /** SHA-256 of the seat token. The token itself is only ever in the phone's cookie. */
  tokenHash: string;
}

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

export interface TeamRecord {
  version: 1;
  id: string;
  /** IANA time zone, set when the team starts, so a new puzzle arrives at local midnight. */
  timeZone: string;
  createdAt: number;
  seats: Record<Seat, SeatRecord | null>;
  /** The one open join link, for one seat, until it's used or expires. */
  invite: {
    seat: Seat;
    secret: string;
    expiresAt: number;
    /** A short code for the same link, while it lasts (see codes.ts). */
    code?: { code: string; expiresAt: number };
  } | null;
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
  /** The browsers each seat wants told when it's their turn, oldest first. */
  push?: Partial<Record<Seat, PushSubscriber[]>>;
}

export function createTeam(options: {
  id: string;
  name: string;
  timeZone: string;
  tokenHash: string;
  inviteSecret: string;
  now: number;
  practice?: TeamRecord['practice'];
  opening?: TeamRecord['opening'];
}): TeamRecord {
  return {
    ...(options.practice && { practice: options.practice }),
    ...(options.opening && { opening: options.opening }),
    version: 1,
    id: options.id,
    timeZone: options.timeZone,
    createdAt: options.now,
    seats: { 1: { name: options.name, tokenHash: options.tokenHash }, 2: null },
    invite: { seat: 2, secret: options.inviteSecret, expiresAt: options.now + INVITE_TTL_MS },
  };
}

/** Whether `tokenHash` is the hash on file for `seat`. */
export function holdsSeat(team: TeamRecord, seat: Seat, tokenHash: string): boolean {
  const record = team.seats[seat];
  return record !== null && sameString(record.tokenHash, tokenHash);
}

/** The open invite, if `secret` matches it and it hasn't expired. */
export function openInvite(team: TeamRecord, secret: string, now: number): TeamRecord['invite'] {
  const { invite } = team;
  if (!invite || invite.expiresAt <= now || !sameString(invite.secret, secret)) return null;
  return invite;
}

/**
 * Claims the invited seat with a new token. Returns the updated team, with
 * the link used up, or null if the link isn't open.
 */
export function claimSeat(
  team: TeamRecord,
  options: { secret: string; name: string; tokenHash: string; now: number; today: IsoDate },
): { team: TeamRecord; seat: Seat } | null {
  const invite = openInvite(team, options.secret, options.now);
  if (!invite) return null;
  // Joined the day the hint was for: from here on it's a daily game like any other.
  const { opening, ...rest } = team;
  const late = opening && opening.date !== options.today;
  return {
    seat: invite.seat,
    team: {
      ...rest,
      ...(late && { opening }),
      seats: { ...team.seats, [invite.seat]: { name: options.name, tokenHash: options.tokenHash } },
      // The seat's old phone stops hearing about it.
      ...(team.push && { push: { ...team.push, [invite.seat]: [] } }),
      invite: null,
    },
  };
}

/** A fresh link for the partner's seat, replacing any open one. */
export function inviteForPartner(
  team: TeamRecord,
  bySeat: Seat,
  secret: string,
  now: number,
): TeamRecord {
  return {
    ...team,
    invite: { seat: partnerOf(bySeat), secret, expiresAt: now + INVITE_TTL_MS },
  };
}

/** A phone's browser and its Home Screen app each count as one, with room for a computer. */
const MAX_SUBSCRIBERS = 4;

/** Adds a browser to those a seat wants told. The same team if nothing changed. */
export function withSubscriber(team: TeamRecord, seat: Seat, added: PushSubscriber): TeamRecord {
  const known = team.push?.[seat] ?? [];
  if (known.some((s) => JSON.stringify(s) === JSON.stringify(added))) return team;
  const others = known.filter((s) => s.endpoint !== added.endpoint);
  return {
    ...team,
    push: { ...team.push, [seat]: [...others, added].slice(-MAX_SUBSCRIBERS) },
  };
}

/** Forgets some of a seat's browsers. */
export function withoutSubscribers(
  team: TeamRecord,
  seat: Seat,
  endpoints: readonly string[],
): TeamRecord {
  const left = (team.push?.[seat] ?? []).filter((s) => !endpoints.includes(s.endpoint));
  return { ...team, push: { ...team.push, [seat]: left } };
}

/**
 * Takes a player off the team and forgets what it knew about them: their name,
 * their phone's token, where to notify them and the extra puzzles they've had.
 * The games stay, for the partner. A link they'd made goes too, but one their
 * partner made for them still brings them back.
 */
export function withoutPlayer(team: TeamRecord, seat: Seat): TeamRecord {
  const other = partnerOf(seat);
  const { push, seen } = team;
  const next: TeamRecord = {
    ...team,
    seats: { ...team.seats, [seat]: null },
    invite: team.seats[other] && team.invite?.seat === seat ? team.invite : null,
  };
  if (push) next.push = { [other]: push[other] ?? [] };
  if (seen) next.seen = { [other]: seen[other] ?? [] };
  return next;
}

/** Nobody is on the team any more, so nothing about it needs keeping. */
export const abandoned = (team: TeamRecord) => !team.seats[1] && !team.seats[2];

/** Drops the opening hint once its game is finished, so the team moves on to today's. */
export function finishOpening(team: TeamRecord, date: IsoDate): TeamRecord {
  if (team.opening?.date !== date) return team;
  const next = { ...team };
  delete next.opening;
  return next;
}

/** Records a short code for the open link, if it's still the link the code was made for. */
export function withCode(
  team: TeamRecord,
  secret: string,
  code: { code: string; expiresAt: number },
): TeamRecord | null {
  if (team.invite?.secret !== secret) return null;
  return { ...team, invite: { ...team.invite, code } };
}

export function names(team: TeamRecord): Record<Seat, string | null> {
  return { 1: team.seats[1]?.name ?? null, 2: team.seats[2]?.name ?? null };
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

export function paired(team: TeamRecord): boolean {
  return team.seats[1] !== null && team.seats[2] !== null;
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
