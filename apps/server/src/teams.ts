/**
 * A team: two seats, the team's time zone, and at most one open join link.
 * Pure functions over the record the Team Durable Object stores, so the
 * pairing rules are tested without a runtime.
 *
 * Seat 1 starts the team and gets a link for seat 2. Once both are taken,
 * either player can make a fresh link for the other's seat, for a new phone;
 * claiming it replaces that seat's token, so the old phone is signed out.
 */

import { addDays, partnerOf, type IsoDate, type Seat, type TeamInfo } from '@two-down/game';
import { INVITE_TTL_MS, sameString } from './auth.ts';
import type { PushSubscriber } from './push.ts';

export interface SeatRecord {
  name: string;
  /** SHA-256 of the seat token. The token itself is only ever in the phone's cookie. */
  tokenHash: string;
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

/** Closes the open link, when whoever sent it leaves before anyone joins. */
export function cancelInvite(team: TeamRecord): TeamRecord {
  return paired(team) ? team : { ...team, invite: null };
}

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
