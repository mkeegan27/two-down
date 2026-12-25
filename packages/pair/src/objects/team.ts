/**
 * A team's own storage: its seats, its open join link and who to notify, with
 * the rules for each in `server/team.ts`. It also cleans up, taking a player
 * who leaves out of every game room, and deleting a team nobody uses. A game
 * extends it to start teams and to keep more about them.
 */

import { DurableObject } from 'cloudflare:workers';
import type { IsoDate } from '../dates.ts';
import type { TeamView } from '../room.ts';
import { partnerOf, type Seat } from '../seat.ts';
import { todayIn } from '../server/seats.ts';
import { sendNotice, type Notice, type PushSubscriber } from '../server/push.ts';
import {
  abandoned,
  alsoHeldBy,
  holdsSeat,
  inviteExpired,
  inviteForPartner,
  names,
  openInvite,
  usedLinkFrom,
  withCode,
  withoutPlayer,
  withoutSubscribers,
  withSubscriber,
  type PairRecord,
} from '../server/team.ts';

/** A team nobody opens for this long is deleted. Browsers forget a seat after as long. */
const IDLE_MS = 400 * 24 * 60 * 60 * 1000;
/** How stale the note of when a team was last opened may get, to save on writes. */
const ACTIVE_MS = 7 * 24 * 60 * 60 * 1000;
/** Rooms tidied at a time, and how long to wait if that fails. */
const TIDY_ROOMS = 50;
const TIDY_RETRY_MS = 60 * 60 * 1000;

/** How long a team that has nothing left in it is kept, for phones that still point to it. */
const RETIRED_MS = 30 * 24 * 60 * 60 * 1000;

/** Going through a team's rooms after someone leaves: the day it began, and the next room. */
interface Tidying {
  /** New each time someone leaves, so a batch under way can tell it's out of date. */
  id: string;
  today: IsoDate;
  next: number;
}

/** What a team asks of each game room as players leave. Any `PairRoom` does. */
export interface TidyRoom {
  playerLeft(names: TeamView['names']): Promise<void>;
  erase(): Promise<void>;
}

/** `Team` is the record a game stores: the pair, and whatever the game adds to it. */
export abstract class PairTeam<Env, Team extends PairRecord> extends DurableObject<Env> {
  /**
   * The name of every room the team may have used, up to `today`. The order
   * must not change from one call to the next: they're tidied a batch at a time.
   */
  protected abstract roomNames(team: Team, today: IsoDate): string[];

  /** The game room with this name. */
  protected abstract room(name: string): TidyRoom;

  /** The Authorization header for a notification from `site` through `service` (see push.ts). */
  protected abstract signNotice(service: string, site: string): Promise<string>;

  /** Takes a player off the team. A game that keeps more about a player forgets it here. */
  protected withoutPlayer(team: Team, seat: Seat): Team {
    return withoutPlayer(team, seat);
  }

  protected async load(): Promise<Team | null> {
    return (await this.ctx.storage.get<Team>('team')) ?? null;
  }

  protected async save(team: Team): Promise<void> {
    await this.ctx.storage.put('team', team);
  }

  /** Stores a new team. False if this id is already taken. */
  protected async start(team: Team): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(team);
    await this.opened();
    return true;
  }

  /** The team, if `tokenHash` holds `seat` on it. */
  async forSeat(seat: Seat, tokenHash: string): Promise<Team | null> {
    const team = await this.load();
    if (!team || !holdsSeat(team, seat, tokenHash)) return null;
    await this.opened();
    return team;
  }

  /** Notes that the team is in use, and puts off deleting it. */
  private async opened(): Promise<void> {
    if (await this.ctx.storage.get<boolean>('retired')) return;
    const now = Date.now();
    if (now - ((await this.ctx.storage.get<number>('active')) ?? 0) < ACTIVE_MS) return;
    await this.ctx.storage.put('active', now);
    if (!(await this.ctx.storage.get<Tidying>('tidying'))) {
      await this.ctx.storage.setAlarm(now + IDLE_MS);
    }
  }

  /** Deletes the team a month from now, whoever opens it meanwhile. */
  protected async retire(): Promise<void> {
    const now = Date.now();
    await this.ctx.storage.put({ retired: true, active: now + RETIRED_MS - IDLE_MS });
    await this.ctx.storage.setAlarm(now + RETIRED_MS);
  }

  /** The team and the invited seat, if `secret` opens it. Changes nothing. */
  async peek(secret: string, now: number): Promise<{ team: Team; seat: Seat } | null> {
    const team = await this.load();
    const invite = team && openInvite(team, secret, now);
    return team && invite ? { team, seat: invite.seat } : null;
  }

  /** Who sent the link `secret` is from, if it's only too old to work, or someone else has used it. */
  async closedLink(
    secret: string,
    now: number,
  ): Promise<{ from: string | null; taken: boolean } | null> {
    const team = await this.load();
    if (!team) return null;
    const usedFrom = usedLinkFrom(team, secret);
    if (usedFrom) return { from: usedFrom, taken: true };
    if (!team.invite || !inviteExpired(team, secret, now)) return null;
    return { from: team.seats[partnerOf(team.invite.seat)]?.name ?? null, taken: false };
  }

  /** A fresh join link for the partner of `seat`, if `tokenHash` holds it. */
  async invite(seat: Seat, tokenHash: string, secret: string, now: number): Promise<Team | null> {
    const team = await this.forSeat(seat, tokenHash);
    if (!team) return null;
    const next = inviteForPartner(team, seat, secret, now);
    await this.save(next);
    return next;
  }

  /** Shows a short code with the open link, if `secret` is still that link's. */
  async attachCode(
    secret: string,
    code: { code: string; expiresAt: number },
  ): Promise<Team | null> {
    const team = await this.load();
    const next = team && withCode(team, secret, code);
    if (!next) return null;
    await this.save(next);
    return next;
  }

  /** Lets the same player hold `seat` from their Home Screen app too. False if they've lost it. */
  async alsoHold(seat: Seat, tokenHash: string, added: string): Promise<boolean> {
    const team = await this.forSeat(seat, tokenHash);
    const next = team && alsoHeldBy(team, seat, tokenHash, added);
    if (!next) return false;
    await this.save(next);
    return true;
  }

  /**
   * The player in `seat` is leaving, so forget them. Once nobody is left, the
   * whole team is deleted, games and all.
   */
  async left(seat: Seat, tokenHash: string): Promise<void> {
    const team = await this.forSeat(seat, tokenHash);
    if (!team) return;
    await this.startTidying(this.withoutPlayer(team, seat));
  }

  /** Saves the team, then has the alarm bring its rooms in line with who's left on it. */
  private async startTidying(team: Team): Promise<void> {
    const tidying: Tidying = {
      id: crypto.randomUUID(),
      today: todayIn(team.timeZone, new Date()),
      next: 0,
    };
    await this.ctx.storage.put({ team, tidying });
    await this.ctx.storage.setAlarm(Date.now());
  }

  /**
   * Tidies a team's rooms, a batch at a time: takes a player who left out of
   * them or, with nobody left, deletes them and then the team. When there's
   * nothing to tidy, it's here to see whether the team has been idle too long.
   */
  override async alarm(): Promise<void> {
    const team = await this.load();
    if (!team) return;
    const tidying = await this.ctx.storage.get<Tidying>('tidying');
    if (!tidying) {
      const idleAt = ((await this.ctx.storage.get<number>('active')) ?? 0) + IDLE_MS;
      if (Date.now() < idleAt) await this.ctx.storage.setAlarm(idleAt);
      else await this.startTidying(this.withoutPlayer(this.withoutPlayer(team, 1), 2));
      return;
    }
    const rooms = this.roomNames(team, tidying.today);
    const next = tidying.next + TIDY_ROOMS;
    // Someone else leaving meanwhile starts over, with an alarm of its own.
    const current = async () => (await this.ctx.storage.get<Tidying>('tidying'))?.id === tidying.id;
    try {
      await Promise.all(
        rooms.slice(tidying.next, next).map((name) => {
          const room = this.room(name);
          return abandoned(team) ? room.erase() : room.playerLeft(names(team));
        }),
      );
    } catch (error) {
      console.error('Couldn’t tidy a team’s games; trying again later', error);
      if (await current()) await this.ctx.storage.setAlarm(Date.now() + TIDY_RETRY_MS);
      return;
    }
    if (!(await current())) return;
    if (next < rooms.length) {
      await this.ctx.storage.put('tidying', { ...tidying, next } satisfies Tidying);
      await this.ctx.storage.setAlarm(Date.now());
    } else if (abandoned(team)) {
      await this.ctx.storage.deleteAll();
    } else {
      await this.ctx.storage.delete('tidying');
      await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    }
  }

  /** Notifies this browser from now on, when `seat` has something to hear. */
  async subscribe(seat: Seat, tokenHash: string, subscriber: PushSubscriber): Promise<void> {
    const team = await this.forSeat(seat, tokenHash);
    const next = team && withSubscriber(team, seat, subscriber);
    if (next && next !== team) await this.save(next);
  }

  async unsubscribe(seat: Seat, tokenHash: string, endpoint: string): Promise<void> {
    const team = await this.forSeat(seat, tokenHash);
    if (team) await this.save(withoutSubscribers(team, seat, [endpoint]));
  }

  /** Sends `notice` to every browser `seat` asked for. True if it reached a push service. */
  async notify(seat: Seat, notice: Notice): Promise<boolean> {
    const subscribers = (await this.load())?.push?.[seat] ?? [];
    const results = await Promise.all(
      subscribers.map(async (to) => {
        try {
          const { origin: service } = new URL(to.endpoint);
          const result = await sendNotice(to, notice, await this.signNotice(service, to.origin));
          if (result === 'failed') console.error('A push service refused a notice', service);
          return result;
        } catch (error) {
          console.error('Couldn’t send a notice', error);
          return 'failed';
        }
      }),
    );
    const gone = subscribers.filter((_, i) => results[i] === 'gone').map((s) => s.endpoint);
    // Read again: the team may have changed while those were on their way.
    const team = gone.length > 0 ? await this.load() : null;
    if (team) await this.save(withoutSubscribers(team, seat, gone));
    return results.includes('sent');
  }
}
