/**
 * The two Durable Objects. Each is a thin shell: storage and sockets here,
 * every rule in `teams.ts` and `referee.ts`, which are tested on their own.
 *
 * - `Team`, one per team: the seats, the time zone, the open join link, and
 *   a summary of every finished game, for lifetime stats.
 * - `GameRoom`, one per team per day: the game, refereed. Both phones hold a
 *   WebSocket to it. It uses WebSocket hibernation, so a game nobody is
 *   playing costs nothing while the sockets stay open.
 */

import { DurableObject } from 'cloudflare:workers';
import {
  MAX_MESSAGE_BYTES,
  parseClientMessage,
  summarize,
  teamStats,
  viewFor,
  type ClientMessage,
  type GameSummary,
  type IsoDate,
  type PlayerView,
  type Seat,
  type ServerMessage,
  type TeamStats,
  type TeamView,
} from '@two-down/game';
import { extraPuzzle, lexicon, practicePuzzle, puzzleOn } from './api.ts';
import {
  backfillDays,
  begun,
  judge,
  newRoom,
  roomName,
  roomNames,
  viewMessage,
  type RoomRecord,
  firstExtraTurn,
  isDaily,
  isOver,
} from './referee.ts';
import { sameString, todayIn } from './auth.ts';
import {
  CODE_TTL_MS,
  TRY_WINDOW_MS,
  countWrong,
  mayTry,
  randomCode,
  type CodeTarget,
  type TryCount,
} from './codes.ts';
import { requestKey, spend, type LimitEnv } from './limits.ts';
import {
  gamePath,
  newSiteKeys,
  noticeAfter,
  sendNotice,
  SIGNATURE_MS,
  signFor,
  type Notice,
  type PushSubscriber,
  type SiteKeys,
} from './push.ts';
import type { ExtraRow, GameRow, PairRow } from './metrics.ts';
import type { UpdatesEnv } from './updates.ts';
import {
  abandoned,
  claimSeat,
  createTeam,
  finishOpening,
  holdsSeat,
  inviteForPartner,
  names,
  openInvite,
  paired,
  withCode,
  withoutPlayer,
  withoutSubscribers,
  withSubscriber,
  type TeamRecord,
  finishExtra,
  startExtra,
  withSeen,
} from './teams.ts';

import {
  pickPuzzle,
  revokeKey,
  summarizeKey,
  useKey,
  type KeyRecord,
  type KeyStatus,
  type KeySummary,
  type PhoneRecord,
} from './practice.ts';

export interface Env extends LimitEnv, UpdatesEnv {
  /** The site's static files. */
  ASSETS?: Fetcher;
  TEAMS: DurableObjectNamespace<Team>;
  ROOMS: DurableObjectNamespace<GameRoom>;
  CODES: DurableObjectNamespace<JoinCodes>;
  PRACTICE: DurableObjectNamespace<Practice>;
  METRICS: DurableObjectNamespace<Metrics>;
  PUSH: DurableObjectNamespace<Push>;
  /**
   * Lets `pnpm practice:key` make, list and revoke practice keys, and
   * `pnpm metrics:link` open the metrics page. Unset: those routes don't exist.
   */
  PRACTICE_ADMIN_TOKEN?: string;
}

/** A team nobody opens for this long is deleted. Browsers forget a seat after as long. */
const IDLE_MS = 400 * 24 * 60 * 60 * 1000;
/** How stale the note of when a team was last opened may get, to save on writes. */
const ACTIVE_MS = 7 * 24 * 60 * 60 * 1000;
/** Rooms tidied at a time, and how long to wait if that fails. */
const TIDY_ROOMS = 50;
const TIDY_RETRY_MS = 60 * 60 * 1000;

/** Going through a team's rooms after someone leaves: the day it began, and the next room. */
interface Tidying {
  /** New each time someone leaves, so a batch under way can tell it's out of date. */
  id: string;
  today: IsoDate;
  next: number;
}

export class Team extends DurableObject<Env> {
  private async load(): Promise<TeamRecord | null> {
    return (await this.ctx.storage.get<TeamRecord>('team')) ?? null;
  }

  private async save(team: TeamRecord): Promise<void> {
    await this.ctx.storage.put('team', team);
  }

  /** Starts the team. False if this id is already taken. */
  async create(options: Parameters<typeof createTeam>[0]): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(createTeam(options));
    await this.opened();
    return true;
  }

  /** The team, if `tokenHash` holds `seat` on it. */
  async forSeat(seat: Seat, tokenHash: string): Promise<TeamRecord | null> {
    const team = await this.load();
    if (!team || !holdsSeat(team, seat, tokenHash)) return null;
    await this.opened();
    return team;
  }

  /** Notes that the team is in use, and puts off deleting it. */
  private async opened(): Promise<void> {
    const now = Date.now();
    if (now - ((await this.ctx.storage.get<number>('active')) ?? 0) < ACTIVE_MS) return;
    await this.ctx.storage.put('active', now);
    if (!(await this.ctx.storage.get<Tidying>('tidying'))) {
      await this.ctx.storage.setAlarm(now + IDLE_MS);
    }
  }

  /** The team and the invited seat, if `secret` opens it. Changes nothing. */
  async peek(secret: string, now: number): Promise<{ team: TeamRecord; seat: Seat } | null> {
    const team = await this.load();
    const invite = team && openInvite(team, secret, now);
    return team && invite ? { team, seat: invite.seat } : null;
  }

  async claim(
    options: Parameters<typeof claimSeat>[1],
  ): Promise<{ team: TeamRecord; seat: Seat } | null> {
    const team = await this.load();
    const claimed = team && claimSeat(team, options);
    if (!claimed) return null;
    await this.save(claimed.team);
    // A seat moving to a new phone is the same pair.
    if (!paired(team)) this.count(claimed.team, options.now);
    return claimed;
  }

  /** A fresh join link for the partner of `seat`, if `tokenHash` holds it. */
  async invite(
    seat: Seat,
    tokenHash: string,
    secret: string,
    now: number,
  ): Promise<TeamRecord | null> {
    const team = await this.forSeat(seat, tokenHash);
    if (!team) return null;
    const next = inviteForPartner(team, seat, secret, now);
    await this.save(next);
    return next;
  }

  /**
   * The player in `seat` is leaving, so forget them. Once nobody is left, the
   * whole team is deleted, games and all.
   */
  async left(seat: Seat, tokenHash: string): Promise<void> {
    const team = await this.forSeat(seat, tokenHash);
    if (!team) return;
    await this.startTidying(withoutPlayer(team, seat));
  }

  /** Saves the team, then has the alarm bring its rooms in line with who's left on it. */
  private async startTidying(team: TeamRecord): Promise<void> {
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
      else await this.startTidying(withoutPlayer(withoutPlayer(team, 1), 2));
      return;
    }
    const rooms = roomNames(team, tidying.today);
    const next = tidying.next + TIDY_ROOMS;
    // Someone else leaving meanwhile starts over, with an alarm of its own.
    const current = async () => (await this.ctx.storage.get<Tidying>('tidying'))?.id === tidying.id;
    try {
      await Promise.all(
        rooms.slice(tidying.next, next).map((name) => {
          const room = this.env.ROOMS.getByName(name);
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

  /** Notifies this browser from now on when `seat` is up. */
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
          const authorization = await this.env.PUSH.getByName('all').sign(service, to.origin);
          const result = await sendNotice(to, notice, authorization);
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

  /**
   * Starts an extra game for `seat`'s pair, or finds the one that's going.
   * `seen` is every extra puzzle this player has been given on any team.
   */
  async startExtra(
    seat: Seat,
    tokenHash: string,
    seen: readonly number[],
    pool: { date: IsoDate; size: number },
  ): Promise<TeamRecord | null> {
    const team = await this.forSeat(seat, tokenHash);
    const next = team && startExtra(withSeen(team, seat, seen), seat, pool);
    if (next && next !== team) await this.save(next);
    return next;
  }

  /** Notes extra puzzles that `seat`'s player has been given on other teams. */
  async sawExtras(seat: Seat, tokenHash: string, puzzles: readonly number[]): Promise<void> {
    const team = await this.forSeat(seat, tokenHash);
    const next = team && withSeen(team, seat, puzzles);
    if (next && next !== team) await this.save(next);
  }

  async finishExtra(n: number): Promise<void> {
    const team = await this.load();
    if (!team) return;
    await this.save(finishExtra(team, n));
    this.count(team, team.createdAt, undefined, { n, played1: 0, played2: 0, finished: 1 });
  }

  /** Counts `seat` as having tried extra game `n` for metrics, on their first turn in it. */
  async playedExtra(n: number, seat: Seat): Promise<void> {
    const team = await this.load();
    if (!team) return;
    const played1 = seat === 1 ? 1 : 0;
    const played2 = seat === 2 ? 1 : 0;
    this.count(team, team.createdAt, undefined, { n, played1, played2, finished: 0 });
  }

  /** Keeps a finished game's summary. A day has one game, so this replaces any earlier one. */
  async record(summary: GameSummary): Promise<void> {
    await this.ctx.storage.put(`game:${summary.date}`, summary);
    const team = await this.load();
    if (!team) return;
    if (team.opening) await this.save(finishOpening(team, summary.date));
    this.count(team, team.createdAt, summary);
  }

  /** Counts today's game for metrics, once its first turn is played. */
  async began(date: IsoDate): Promise<void> {
    const team = await this.load();
    if (team) this.count(team, team.createdAt, { date, turns: null, result: null });
  }

  /**
   * Tells Metrics about this pair, without holding up the game. The first
   * time, it sends every finished game on file, so pairs from before metrics
   * bring their history. A missed count is logged and never blocks play.
   */
  private count(
    team: TeamRecord,
    pairedAt: number,
    game?: Omit<GameRow, 'team'>,
    extra?: Omit<ExtraRow, 'team'>,
  ): void {
    if (team.practice) return;
    const send = async () => {
      const first = !(await this.ctx.storage.get<boolean>('counted'));
      const past = first
        ? [...(await this.ctx.storage.list<GameSummary>({ prefix: 'game:' })).values()]
        : [];
      const games = [...past, ...(game ? [game] : [])].map(({ date, turns, result }) => ({
        team: team.id,
        date,
        turns,
        result,
      }));
      const day = todayIn(team.timeZone, new Date(pairedAt));
      const extras = extra ? [{ team: team.id, ...extra }] : [];
      await this.env.METRICS.getByName('all').count({ team: team.id, paired: day }, games, extras);
      if (first) await this.ctx.storage.put('counted', true);
    };
    this.ctx.waitUntil(
      send().catch((error: unknown) => {
        console.error('Couldn’t count for metrics', error);
      }),
    );
  }

  /**
   * The team's lifetime stats, as of `today` in its time zone. The first time,
   * it gathers any games finished before stats were kept from their rooms.
   */
  async stats(today: IsoDate): Promise<TeamStats | null> {
    const team = await this.load();
    if (!team) return null;
    if (!(await this.ctx.storage.get<boolean>('backfilled'))) {
      const startedOn = todayIn(team.timeZone, new Date(team.createdAt));
      for (const date of backfillDays(startedOn, today)) {
        const summary = await this.env.ROOMS.getByName(roomName(team.id, date)).summary();
        if (summary) await this.record(summary);
      }
      await this.ctx.storage.put('backfilled', true);
    }
    const games = await this.ctx.storage.list<GameSummary>({ prefix: 'game:' });
    return teamStats([...games.values()], today);
  }

  /** Shows a short code with the open link, if `secret` is still that link's. */
  async attachCode(
    secret: string,
    code: { code: string; expiresAt: number },
  ): Promise<TeamRecord | null> {
    const team = await this.load();
    const next = team && withCode(team, secret, code);
    if (!next) return null;
    await this.save(next);
    return next;
  }
}

/**
 * Every live short join code, in one object: codes are global, so one place
 * has to hand them out without clashes. It also counts wrong tries per
 * address. An alarm sweeps out what has expired.
 */
export class JoinCodes extends DurableObject<Env> {
  /** A fresh code for a team's open link. */
  async issue(
    target: Omit<CodeTarget, 'expiresAt'>,
    now: number,
  ): Promise<{ code: string; expiresAt: number }> {
    const expiresAt = now + CODE_TTL_MS;
    for (let attempt = 0; attempt < 50; attempt++) {
      const code = randomCode();
      const taken = await this.ctx.storage.get<CodeTarget>(`code:${code}`);
      if (taken && taken.expiresAt > now) continue;
      await this.ctx.storage.put(`code:${code}`, { ...target, expiresAt } satisfies CodeTarget);
      await this.sweepLater(now);
      return { code, expiresAt };
    }
    throw new Error('No free join code');
  }

  /**
   * The link a code points to, or why not: 'unknown' for a wrong or expired
   * code, 'wait' once `address` has had too many wrong tries.
   */
  async resolve(
    code: string,
    address: string,
    now: number,
  ): Promise<Omit<CodeTarget, 'expiresAt'> | 'unknown' | 'wait'> {
    const triesKey = `tries:${address}`;
    const tries = await this.ctx.storage.get<TryCount>(triesKey);
    if (!mayTry(tries, now)) return 'wait';
    const target = await this.ctx.storage.get<CodeTarget>(`code:${code}`);
    if (target && target.expiresAt > now) return { teamId: target.teamId, secret: target.secret };
    await this.ctx.storage.put(triesKey, countWrong(tries, now));
    await this.sweepLater(now);
    return 'unknown';
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    const stale: string[] = [];
    for (const [key, value] of await this.ctx.storage.list<CodeTarget | TryCount>()) {
      const done =
        'expiresAt' in value ? value.expiresAt <= now : now - value.windowStart >= TRY_WINDOW_MS;
      if (done) stale.push(key);
    }
    for (let i = 0; i < stale.length; i += 128)
      await this.ctx.storage.delete(stale.slice(i, i + 128));
    const left = (await this.ctx.storage.list({ limit: 1 })).size;
    if (left > 0) await this.ctx.storage.setAlarm(now + CODE_TTL_MS);
  }

  private async sweepLater(now: number): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(now + CODE_TTL_MS);
    }
  }
}

/**
 * Practice keys and unlocked phones, in one object (see practice.ts). Small:
 * a few keys and the phones they unlocked.
 */
export class Practice extends DurableObject<Env> {
  async createKey(key: KeyRecord): Promise<boolean> {
    if (await this.ctx.storage.get(`key:${key.id}`)) return false;
    await this.ctx.storage.put(`key:${key.id}`, key);
    return true;
  }

  async listKeys(now: number): Promise<KeySummary[]> {
    const keys = await this.ctx.storage.list<KeyRecord>({ prefix: 'key:' });
    return [...keys.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((k) => summarizeKey(k, now));
  }

  async revokeKey(id: string, now: number): Promise<KeySummary | null> {
    const key = await this.ctx.storage.get<KeyRecord>(`key:${id}`);
    if (!key) return null;
    const next = revokeKey(key, now);
    await this.ctx.storage.put(`key:${id}`, next);
    return summarizeKey(next, now);
  }

  /**
   * Locks phones again: the ones `keyId` unlocked, or every phone when it's
   * null, which also revokes every key. Returns how many phones were locked.
   */
  async lockPhones(keyId: string | null, now: number): Promise<number> {
    const phones = await this.ctx.storage.list<PhoneRecord>({ prefix: 'phone:' });
    const locking = [...phones].filter(([, p]) => keyId === null || p.keyId === keyId);
    for (let i = 0; i < locking.length; i += 128) {
      await this.ctx.storage.delete(locking.slice(i, i + 128).map(([k]) => k));
    }
    if (keyId === null) {
      const keys = await this.ctx.storage.list<KeyRecord>({ prefix: 'key:' });
      for (const [k, key] of keys) await this.ctx.storage.put(k, revokeKey(key, now));
    }
    return locking.length;
  }

  async isUnlocked(phoneHash: string): Promise<boolean> {
    return (await this.ctx.storage.get(`phone:${phoneHash}`)) !== undefined;
  }

  /**
   * Unlocks a new phone with a key, counting it against the key's cap.
   * 'unknown' for a key that doesn't exist or a wrong secret.
   */
  async unlock(
    keyId: string,
    secretHash: string,
    phoneHash: string,
    now: number,
  ): Promise<'unlocked' | 'unknown' | Exclude<KeyStatus, 'open'>> {
    const key = await this.ctx.storage.get<KeyRecord>(`key:${keyId}`);
    if (!key || !sameString(key.secretHash, secretHash)) return 'unknown';
    const used = useKey(key, now);
    if (typeof used === 'string') return used;
    await this.ctx.storage.put({
      [`key:${keyId}`]: used,
      [`phone:${phoneHash}`]: { unlockedAt: now, keyId, played: [] } satisfies PhoneRecord,
    });
    return 'unlocked';
  }

  /** The practice puzzle an unlocked phone's next game gets, or null if the phone isn't unlocked. */
  async takePuzzle(phoneHash: string, size: number): Promise<number | null> {
    const phone = await this.ctx.storage.get<PhoneRecord>(`phone:${phoneHash}`);
    if (!phone || size < 1) return null;
    const next = (await this.ctx.storage.get<number>('next')) ?? 0;
    const { index, played } = pickPuzzle(phone.played, next, size);
    await this.ctx.storage.put({
      next: (index + 1) % size,
      [`phone:${phoneHash}`]: { ...phone, played } satisfies PhoneRecord,
    });
    return index;
  }
}

/**
 * Holds the site's push key and signs with it, in one object. It makes the
 * key itself, the first time anyone turns notifications on, so there's no
 * secret to set up and the private half never leaves.
 */
export class Push extends DurableObject<Env> {
  private async keys(): Promise<SiteKeys> {
    // Two first requests at once must not make two keys.
    return this.ctx.blockConcurrencyWhile(async () => {
      const known = await this.ctx.storage.get<SiteKeys>('keys');
      if (known) return known;
      const made = await newSiteKeys();
      await this.ctx.storage.put('keys', made);
      return made;
    });
  }

  async publicKey(): Promise<string> {
    return (await this.keys()).publicKey;
  }

  /** The Authorization header for `service`, reused for half its life: Apple asks senders to. */
  async sign(service: string, site: string): Promise<string> {
    const now = Date.now();
    const name = `signed:${service} ${site}`;
    const kept = await this.ctx.storage.get<{ header: string; at: number }>(name);
    if (kept && now - kept.at < SIGNATURE_MS / 2) return kept.header;
    const header = await signFor(service, site, await this.keys(), now);
    await this.ctx.storage.put(name, { header, at: now });
    return header;
  }
}

/** A row as SQLite's types want it. */
type Row<T> = T & Record<string, SqlStorageValue>;

/**
 * One row per pair, one per pair per day and one per extra game, for the private metrics page
 * (see metrics.ts). One object for every team, so they can be counted together.
 */
export class Metrics extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS pairs (team TEXT PRIMARY KEY, paired TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS games (
        team TEXT NOT NULL, date TEXT NOT NULL, turns INTEGER, result TEXT,
        PRIMARY KEY (team, date)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS extras (
        team TEXT NOT NULL, n INTEGER NOT NULL,
        played1 INTEGER NOT NULL, played2 INTEGER NOT NULL, finished INTEGER NOT NULL,
        PRIMARY KEY (team, n)
      ) WITHOUT ROWID;
    `);
  }

  /** Safe to repeat, and in any order: a game that finished never goes back to unfinished. */
  count(pair: PairRow, games: readonly GameRow[], extras: readonly ExtraRow[] = []): void {
    const { sql } = this.ctx.storage;
    sql.exec('INSERT OR IGNORE INTO pairs (team, paired) VALUES (?, ?)', pair.team, pair.paired);
    for (const { team, date, turns, result } of games) {
      sql.exec(
        `INSERT INTO games (team, date, turns, result) VALUES (?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET turns = excluded.turns, result = excluded.result
         WHERE excluded.result IS NOT NULL`,
        team,
        date,
        turns,
        result,
      );
    }
    for (const { team, n, played1, played2, finished } of extras) {
      sql.exec(
        `INSERT INTO extras (team, n, played1, played2, finished) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET played1 = max(played1, excluded.played1),
         played2 = max(played2, excluded.played2), finished = max(finished, excluded.finished)`,
        team,
        n,
        played1,
        played2,
        finished,
      );
    }
  }

  rows(): { pairs: PairRow[]; games: GameRow[]; extras: ExtraRow[] } {
    const { sql } = this.ctx.storage;
    return {
      pairs: sql.exec<Row<PairRow>>('SELECT team, paired FROM pairs').toArray(),
      games: sql.exec<Row<GameRow>>('SELECT team, date, turns, result FROM games').toArray(),
      extras: sql
        .exec<Row<ExtraRow>>('SELECT team, n, played1, played2, finished FROM extras')
        .toArray(),
    };
  }
}

/** What the Worker tells a room about the phone it's connecting. */
export interface Arrival {
  teamId: string;
  date: IsoDate;
  seat: Seat;
  names: TeamView['names'];
  /** A practice game's puzzle, by index into the practice pool. */
  practice?: number;
  /** An extra game: its number, its puzzle by index into their pool, and who goes first. */
  extra?: { n: number; puzzle: number; by: Seat };
}

/** Request headers the Worker sets when it hands a room a WebSocket. Never from a phone. */
const ARRIVAL_HEADER = 'x-two-down-arrival';

export function arrivalRequest(request: Request, arrival: Arrival): Request {
  const headers = new Headers(request.headers);
  headers.set(ARRIVAL_HEADER, JSON.stringify(arrival));
  return new Request(request.url, { method: 'GET', headers });
}

interface Attachment {
  seat: Seat;
  /** Whose rate limit this phone's messages count against. */
  address: string;
  /** The page is hidden: the phone is locked, or it's in another app or tab. */
  away?: boolean;
}

/** Far more tabs than anyone has open; past this, a seat's new sockets are refused. */
const MAX_SOCKETS_PER_SEAT = 8;

export class GameRoom extends DurableObject<Env> {
  private room: RoomRecord | null = null;
  private names: TeamView['names'] = { 1: null, 2: null };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Waking from hibernation rebuilds this object; read the game back before any message.
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomRecord>('room')) ?? null;
      this.names = (await ctx.storage.get<TeamView['names']>('names')) ?? this.names;
    });
  }

  override async fetch(request: Request): Promise<Response> {
    const raw = request.headers.get(ARRIVAL_HEADER);
    if (!raw || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket from the Worker', { status: 400 });
    }
    const arrival = JSON.parse(raw) as Arrival;
    if (this.socketsOf(arrival.seat).length >= MAX_SOCKETS_PER_SEAT) {
      return new Response('Open in too many places', { status: 429 });
    }

    if (!this.room) {
      const { extra } = arrival;
      const practice = arrival.practice !== undefined;
      const puzzle = extra
        ? extraPuzzle(extra.puzzle)
        : arrival.practice !== undefined
          ? practicePuzzle(arrival.practice)
          : puzzleOn(arrival.date);
      if (!puzzle) return new Response('No puzzle today', { status: 404 });
      this.room = newRoom(arrival.teamId, arrival.date, puzzle, { practice, extra });
      await this.ctx.storage.put('room', this.room);
    }
    await this.setNames(arrival.names);

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      seat: arrival.seat,
      address: requestKey(request),
    } satisfies Attachment);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Starts the game with the hint a new team's invite carries (see opening.ts). */
  async open(room: RoomRecord, names: TeamView['names']): Promise<void> {
    if (this.room) return;
    this.room = room;
    await this.ctx.storage.put('room', room);
    await this.setNames(names);
  }

  /** Whether this room's game has begun, so a phone may come back to it after midnight. */
  started(): boolean {
    return this.room !== null;
  }

  /** `seat`'s view of the game, for the start screen, or null if nobody has opened it yet. */
  peek(seat: Seat): PlayerView | null {
    const room = this.room;
    return room ? viewFor(room.state, seat, room.gaveUp) : null;
  }

  /** The finished game's summary, or null if there's no game or it's still going. */
  summary(): GameSummary | null {
    const room = this.room;
    return room && isDaily(room) ? summarize(room.date, room.state, room.gaveUp) : null;
  }

  /** Called by the Worker when a partner joins or moves phones, so names stay current. */
  async refresh(names: TeamView['names']): Promise<void> {
    await this.setNames(names);
    this.broadcast();
  }

  /** Forgets a player who left the team, and closes any phone still open in their seat. */
  async playerLeft(names: TeamView['names']): Promise<void> {
    // Most days have no game. Don't store anything for those.
    if (!this.room && this.names[1] === null && this.names[2] === null) return;
    await this.setNames(names);
    for (const seat of [1, 2] as const) if (names[seat] === null) this.close(seat);
    this.broadcast();
  }

  /** Deletes the game, once nobody is left on the team. */
  async erase(): Promise<void> {
    this.close(1);
    this.close(2);
    this.room = null;
    this.names = { 1: null, 2: null };
    await this.ctx.storage.deleteAll();
  }

  private close(seat: Seat): void {
    for (const ws of this.socketsOf(seat)) ws.close(1000, 'Left the team');
  }

  /** Closes `seat`'s sockets, once a new phone has taken the seat. */
  signOut(seat: Seat): void {
    for (const ws of this.socketsOf(seat)) {
      send(ws, { type: 'seat-moved' });
      ws.close(1000, 'Seat moved to another phone');
    }
  }

  private socketsOf(seat: Seat): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter(
        (ws) =>
          ws.readyState === WebSocket.OPEN &&
          (ws.deserializeAttachment() as Attachment).seat === seat,
      );
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const { seat, address } = ws.deserializeAttachment() as Attachment;
    if (!(await spend(this.env, address))) {
      send(ws, { type: 'refused', reason: 'too-fast' });
      return;
    }
    const message =
      typeof data === 'string' && data.length <= MAX_MESSAGE_BYTES
        ? parseClientMessage(data)
        : null;
    if (message?.type === 'looking') {
      const seen = ws.deserializeAttachment() as Attachment;
      if ((seen.away ?? false) === !message.here) return;
      ws.serializeAttachment({ ...seen, away: !message.here } satisfies Attachment);
      this.broadcast();
      return;
    }
    // Read after the wait above, so a move that landed meanwhile is seen.
    const room = this.room;
    if (!room || !message) {
      send(ws, { type: 'refused', reason: 'bad-message' });
      return;
    }

    if (this.names[1] === null || this.names[2] === null) {
      send(ws, { type: 'refused', reason: 'waiting-for-partner' });
      return;
    }
    const outcome = judge(room, seat, message, lexicon);
    if (outcome.kind === 'refused') {
      send(ws, outcome.reply);
      return;
    }
    const firstTurn = !begun(room) && begun(outcome.room);
    this.room = outcome.room;
    await this.ctx.storage.put('room', outcome.room);
    if (firstTurn && isDaily(outcome.room)) this.countStart(outcome.room);
    if (firstExtraTurn(room, outcome.room, seat)) this.countTry(outcome.room, seat);
    // Before the phones hear the game is over, so stats they ask for include it.
    // Practice and extra games never count.
    const summary = this.summary();
    if (summary) await this.recordForTeam(outcome.room.teamId, summary);
    if (outcome.room.extra !== undefined && isOver(outcome.room)) {
      await this.env.TEAMS.getByName(outcome.room.teamId).finishExtra(outcome.room.extra);
    }
    this.broadcast();
    this.tellPartner(seat, message.type);
  }

  /** Whether `seat` has the game in front of them right now. */
  private looking(seat: Seat): boolean {
    return this.socketsOf(seat).some((ws) => !(ws.deserializeAttachment() as Attachment).away);
  }

  /**
   * Notifies the partner of what `from` just did, if they aren't looking. Not
   * awaited: neither phone waits on a push service.
   */
  private tellPartner(from: Seat, message: ClientMessage['type']): void {
    const room = this.room;
    const to = from === 1 ? 2 : 1;
    const text = room && noticeAfter(room, from, message, this.names, this.looking(to));
    if (!text) return;
    const turns = room.state.turns.length;
    const tell = async () => {
      const sent = await this.env.TEAMS.getByName(room.teamId).notify(to, {
        ...text,
        path: gamePath(room),
        tag:
          room.teamId +
          (room.extra === undefined ? room.date.replaceAll('-', '') : `x${room.extra}`),
      });
      // Only if it's still the turn they were told about.
      if (!sent || message === 'reveal' || this.room?.state.turns.length !== turns) return;
      this.room = { ...this.room, notified: true };
      await this.ctx.storage.put('room', this.room);
      this.broadcast();
    };
    this.ctx.waitUntil(
      tell().catch((error: unknown) => {
        console.error('Couldn’t notify the partner', error);
      }),
    );
  }

  override webSocketClose(ws: WebSocket, code: number): void {
    try {
      ws.close(code === 1005 ? 1000 : code);
    } catch {
      // Already closed.
    }
    this.broadcast(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.broadcast(ws);
  }

  private async recordForTeam(teamId: string, summary: GameSummary): Promise<void> {
    try {
      await this.env.TEAMS.getByName(teamId).record(summary);
    } catch (error) {
      // The game itself is saved; stats just miss it. Never let that block the game.
      console.error('Couldn’t record the game for stats', error);
    }
  }

  /** Counts the game as started. Not awaited: the other phone shouldn't wait on it. */
  private countStart({ teamId, date }: RoomRecord): void {
    this.ctx.waitUntil(
      this.env.TEAMS.getByName(teamId)
        .began(date)
        .catch((error: unknown) => {
          console.error('Couldn’t count the game as started', error);
        }),
    );
  }

  private countTry({ teamId, extra }: RoomRecord, seat: Seat): void {
    if (extra === undefined) return;
    this.ctx.waitUntil(
      this.env.TEAMS.getByName(teamId)
        .playedExtra(extra, seat)
        .catch((error: unknown) => {
          console.error('Couldn’t count the extra game', error);
        }),
    );
  }

  private async setNames(names: TeamView['names']): Promise<void> {
    if (names[1] === this.names[1] && names[2] === this.names[2]) return;
    this.names = names;
    await this.ctx.storage.put('names', names);
  }

  /** Sends every open phone its own view. `leaving` is a socket that's closing. */
  private broadcast(leaving?: WebSocket): void {
    const room = this.room;
    if (!room) return;
    const sockets = this.ctx
      .getWebSockets()
      .filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN);
    const seatOf = (ws: WebSocket) => (ws.deserializeAttachment() as Attachment).seat;
    const online = { 1: false, 2: false };
    for (const ws of sockets) {
      if (!(ws.deserializeAttachment() as Attachment).away) online[seatOf(ws)] = true;
    }
    const team: TeamView = { names: this.names, online };
    for (const ws of sockets) send(ws, viewMessage(room, seatOf(ws), team));
  }
}

function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // The phone went away mid-send; it gets a full view when it reconnects.
  }
}
