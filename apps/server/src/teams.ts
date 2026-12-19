/**
 * A team: two seats, the team's time zone, and at most one open join link.
 * Pure functions over the record the Team Durable Object stores, so the
 * pairing rules are tested without a runtime.
 *
 * Seat 1 starts the team and gets a link for seat 2. Once both are taken,
 * either player can make a fresh link for the other's seat, for a new phone;
 * claiming it replaces that seat's token, so the old phone is signed out.
 */

import { partnerOf, type Seat } from '@two-down/game';
import { INVITE_TTL_MS, sameString } from './auth.ts';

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
}

export function createTeam(options: {
  id: string;
  name: string;
  timeZone: string;
  tokenHash: string;
  inviteSecret: string;
  now: number;
  practice?: TeamRecord['practice'];
}): TeamRecord {
  return {
    ...(options.practice && { practice: options.practice }),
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
  options: { secret: string; name: string; tokenHash: string; now: number },
): { team: TeamRecord; seat: Seat } | null {
  const invite = openInvite(team, options.secret, options.now);
  if (!invite) return null;
  return {
    seat: invite.seat,
    team: {
      ...team,
      seats: { ...team.seats, [invite.seat]: { name: options.name, tokenHash: options.tokenHash } },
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

/** The day whose game room a team plays in now: today, or a practice game's own day. */
export function roomDay(team: TeamRecord, today: string): string {
  return team.practice?.date ?? today;
}

export function paired(team: TeamRecord): boolean {
  return team.seats[1] !== null && team.seats[2] !== null;
}
