/**
 * A pair: two seats, their time zone, and at most one open join link. Pure
 * functions over the record a game's server stores, so the pairing rules are
 * tested without a runtime. A game adds its own fields to `PairRecord`, and
 * these functions keep them as they are.
 *
 * Seat 1 starts the team and gets a link for seat 2. Once both are taken,
 * either player can make a fresh link for the other's seat, for a new phone;
 * claiming it replaces that seat's token, so the old phone is signed out.
 */

import { partnerOf, type Seat } from '../seat.ts';
import type { PushSubscriber } from './push.ts';
import { INVITE_TTL_MS, sameString } from './seats.ts';

export interface SeatRecord {
  name: string;
  /** SHA-256 of the seat token. The token itself is only ever in the phone's cookie. */
  tokenHash: string;
  /**
   * The same for other places this player has the game, oldest first. An
   * iPhone's Home Screen app has cookies of its own, so it needs a token of
   * its own to be on the same teams as the browser.
   */
  alsoHeldBy?: string[];
  /** When someone last joined in this seat, which signs out every phone it had before. */
  since?: number;
}

export interface PairRecord {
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
  /** The last link someone joined with, to tell the next person who taps it who got there first. */
  used?: { seat: Seat; secret: string };
  /** The browsers each seat wants told when it's their turn, oldest first. */
  push?: Partial<Record<Seat, PushSubscriber[]>>;
}

export function createPair(options: {
  id: string;
  name: string;
  timeZone: string;
  tokenHash: string;
  inviteSecret: string;
  now: number;
}): PairRecord {
  return {
    id: options.id,
    timeZone: options.timeZone,
    createdAt: options.now,
    seats: { 1: { name: options.name, tokenHash: options.tokenHash }, 2: null },
    invite: { seat: 2, secret: options.inviteSecret, expiresAt: options.now + INVITE_TTL_MS },
  };
}

/** Whether `tokenHash` is the hash on file for `seat`. */
export function holdsSeat(team: PairRecord, seat: Seat, tokenHash: string): boolean {
  const record = team.seats[seat];
  if (!record) return false;
  return [record.tokenHash, ...(record.alsoHeldBy ?? [])].some((h) => sameString(h, tokenHash));
}

/** How many places besides the first one a seat can be held from. */
const MAX_ALSO_HELD = 3;

/**
 * Lets a second token hold `seat` too, for the same player's Home Screen app.
 * The place that asked, known by `tokenHash`, keeps the seat. Null if it
 * doesn't hold it any more. Moving the seat to a new phone drops them all.
 */
export function alsoHeldBy<T extends PairRecord>(
  team: T,
  seat: Seat,
  tokenHash: string,
  added: string,
): T | null {
  const record = team.seats[seat];
  if (!record || !holdsSeat(team, seat, tokenHash)) return null;
  const others = [...(record.alsoHeldBy ?? []), added].slice(-MAX_ALSO_HELD);
  return { ...team, seats: { ...team.seats, [seat]: { ...record, alsoHeldBy: others } } };
}

/** The open invite, if `secret` matches it and it hasn't expired. */
export function openInvite(team: PairRecord, secret: string, now: number): PairRecord['invite'] {
  const { invite } = team;
  if (!invite || invite.expiresAt <= now || !sameString(invite.secret, secret)) return null;
  return invite;
}

/** Whether `secret` is the latest link's, unused but too old to work. */
export function inviteExpired(team: PairRecord, secret: string, now: number): boolean {
  const { invite } = team;
  return !!invite && invite.expiresAt <= now && sameString(invite.secret, secret);
}

/**
 * Claims the invited seat with a new token. Returns the updated team, with
 * the link used up, or null if the link isn't open.
 */
export function claimSeat<T extends PairRecord>(
  team: T,
  options: { secret: string; name: string; tokenHash: string; now: number },
): { team: T; seat: Seat } | null {
  const invite = openInvite(team, options.secret, options.now);
  if (!invite) return null;
  return {
    seat: invite.seat,
    team: {
      ...team,
      seats: {
        ...team.seats,
        [invite.seat]: { name: options.name, tokenHash: options.tokenHash, since: options.now },
      },
      // The seat's old phone stops hearing about it.
      ...(team.push && { push: { ...team.push, [invite.seat]: [] } }),
      invite: null,
      used: { seat: invite.seat, secret: options.secret },
    },
  };
}

/** Who sent the link `secret` is from, if someone has joined with it. */
export function usedLinkFrom(team: PairRecord, secret: string): string | null {
  const { used } = team;
  if (!used || !sameString(used.secret, secret)) return null;
  return team.seats[partnerOf(used.seat)]?.name ?? null;
}

/** A fresh link for the partner's seat, replacing any open one. */
export function inviteForPartner<T extends PairRecord>(
  team: T,
  bySeat: Seat,
  secret: string,
  now: number,
): T {
  return {
    ...team,
    invite: { seat: partnerOf(bySeat), secret, expiresAt: now + INVITE_TTL_MS },
  };
}

/** A phone's browser and its Home Screen app each count as one, with room for a computer. */
const MAX_SUBSCRIBERS = 4;

/** Adds a browser to those a seat wants told. The same team if nothing changed. */
export function withSubscriber<T extends PairRecord>(
  team: T,
  seat: Seat,
  added: PushSubscriber,
): T {
  const known = team.push?.[seat] ?? [];
  if (known.some((s) => JSON.stringify(s) === JSON.stringify(added))) return team;
  const others = known.filter((s) => s.endpoint !== added.endpoint);
  return {
    ...team,
    push: { ...team.push, [seat]: [...others, added].slice(-MAX_SUBSCRIBERS) },
  };
}

/** Forgets some of a seat's browsers. */
export function withoutSubscribers<T extends PairRecord>(
  team: T,
  seat: Seat,
  endpoints: readonly string[],
): T {
  const left = (team.push?.[seat] ?? []).filter((s) => !endpoints.includes(s.endpoint));
  return { ...team, push: { ...team.push, [seat]: left } };
}

/**
 * Takes a player off the team and forgets what the record knew about them:
 * their name, their phone's token and where to notify them. A link they'd made
 * goes too, but one their partner made for them still brings them back. A game
 * that keeps more about a player has to forget that itself.
 */
export function withoutPlayer<T extends PairRecord>(team: T, seat: Seat): T {
  const other = partnerOf(seat);
  return {
    ...team,
    seats: { ...team.seats, [seat]: null },
    invite: team.seats[other] && team.invite?.seat === seat ? team.invite : null,
    ...(team.push && { push: { [other]: team.push[other] ?? [] } }),
  };
}

/** Nobody is on the team any more, so nothing about it needs keeping. */
export const abandoned = (team: PairRecord) => !team.seats[1] && !team.seats[2];

/** Records a short code for the open link, if it's still the link the code was made for. */
export function withCode<T extends PairRecord>(
  team: T,
  secret: string,
  code: { code: string; expiresAt: number },
): T | null {
  if (team.invite?.secret !== secret) return null;
  return { ...team, invite: { ...team.invite, code } };
}

export function names(team: PairRecord): Record<Seat, string | null> {
  return { 1: team.seats[1]?.name ?? null, 2: team.seats[2]?.name ?? null };
}

export function paired(team: PairRecord): boolean {
  return team.seats[1] !== null && team.seats[2] !== null;
}
