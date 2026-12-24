/**
 * The Durable Objects. The two behind a game are thin shells: what any pair's
 * game needs is in `@two-down/pair/objects`, and 2 Down's rules are in
 * `teams.ts` and `referee.ts`, which are tested on their own.
 *
 * - `Team`, one per team: the seats, the time zone, the open join link, and
 *   a summary of every finished game, for lifetime stats.
 * - `GameRoom`, one per team per day: the game, refereed. Both phones hold a
 *   WebSocket to it.
 */

import { DurableObject } from 'cloudflare:workers';
import {
  parseClientMessage,
  partnerOf,
  summarize,
  teamStats,
  viewFor,
  type ClientMessage,
  type GameSummary,
  type IsoDate,
  type PlayerView,
  type Seat,
  type ServerMessage,
  bestHint,
  secretFor,
  type AnsweredHint,
  type LifetimeStats,
  type TeamView,
} from '@two-down/game';
import {
  inBackground,
  pairArrival,
  PairRoom,
  PairTeam,
  type PairArrival,
} from '@two-down/pair/objects';
import {
  APP_CODE_LENGTH,
  type AppCodeTarget,
  CODE_TTL_MS,
  type CodeTarget,
  countWrong,
  type HeldSeat,
  mayTry,
  newSiteKeys,
  paired,
  randomCode,
  sameString,
  SIGNATURE_MS,
  signFor,
  type SiteKeys,
  spend,
  todayIn,
  TRY_WINDOW_MS,
  type TryCount,
} from '@two-down/pair/server';
import { gamePath, noticeAfter } from './notices.ts';
import { extraPuzzle, lexicon, practicePuzzle, puzzleOn } from './api.ts';
import {
  backfillDays,
  begun,
  judge,
  mayShowSpelling,
  newRoom,
  roomName,
  roomNames,
  viewMessage,
  type RoomRecord,
  firstExtraTurn,
  isDaily,
  isOver,
} from './referee.ts';
import type { LimitEnv } from './limits.ts';
import type { ExtraRow, GameRow, PairRow } from './metrics.ts';
import type { UpdatesEnv } from './updates.ts';
import {
  claimSeat,
  createTeam,
  finishOpening,
  withoutPlayer,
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

export class Team extends PairTeam<Env, TeamRecord> {
  protected override roomNames(team: TeamRecord, today: IsoDate): string[] {
    return roomNames(team, today);
  }

  protected override room(name: string) {
    return this.env.ROOMS.getByName(name);
  }

  protected override signNotice(service: string, site: string): Promise<string> {
    return this.env.PUSH.getByName('all').sign(service, site);
  }

  protected override withoutPlayer(team: TeamRecord, seat: Seat): TeamRecord {
    return withoutPlayer(team, seat);
  }

  /** Starts the team. False if this id is already taken. */
  async create(options: Parameters<typeof createTeam>[0]): Promise<boolean> {
    return this.start(createTeam(options));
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
    inBackground(this.ctx, 'Couldn’t count for metrics', send);
  }

  /**
   * The team's lifetime stats, as of `today` in its time zone. The first time,
   * it gathers earlier games from their rooms: ones finished before stats
   * were kept, or before a summary said whose hint was best.
   * The best hint ever comes from its game's room, as summaries hold no letters.
   */
  async stats(today: IsoDate): Promise<LifetimeStats | null> {
    const team = await this.load();
    if (!team) return null;
    if (!(await this.ctx.storage.get<boolean>('backfilledBest'))) {
      const startedOn = todayIn(team.timeZone, new Date(team.createdAt));
      for (const date of backfillDays(startedOn, today)) {
        const summary = await this.env.ROOMS.getByName(roomName(team.id, date)).summary();
        if (summary) await this.record(summary);
      }
      await this.ctx.storage.put('backfilledBest', true);
    }
    const games = await this.ctx.storage.list<GameSummary>({ prefix: 'game:' });
    const totals = teamStats([...games.values()], today);
    const best =
      totals.bestHintOn === null
        ? null
        : await this.env.ROOMS.getByName(roomName(team.id, totals.bestHintOn)).bestHint();
    return { ...totals, bestHint: best };
  }
}

/**
 * Every live short join code and app code, in one object: codes are global,
 * so one place has to hand them out without clashes. It also counts wrong
 * tries per address, for both kinds together. An alarm sweeps out what has expired.
 */
export class JoinCodes extends DurableObject<Env> {
  /** A fresh code for a team's open link. */
  async issue(
    target: Omit<CodeTarget, 'expiresAt'>,
    now: number,
  ): Promise<{ code: string; expiresAt: number }> {
    return this.handOut('code', () => randomCode(), target, now);
  }

  /** A fresh code that puts `seats` in their player's Home Screen app too. */
  async issueForApp(seats: HeldSeat[], now: number): Promise<{ code: string; expiresAt: number }> {
    return this.handOut('app', () => randomCode(APP_CODE_LENGTH), { seats }, now);
  }

  private async handOut(
    kind: 'code' | 'app',
    pick: () => string,
    target: object,
    now: number,
  ): Promise<{ code: string; expiresAt: number }> {
    const expiresAt = now + CODE_TTL_MS;
    for (let attempt = 0; attempt < 50; attempt++) {
      const code = pick();
      const taken = await this.ctx.storage.get<{ expiresAt: number }>(`${kind}:${code}`);
      if (taken && taken.expiresAt > now) continue;
      await this.ctx.storage.put(`${kind}:${code}`, { ...target, expiresAt });
      await this.sweepLater(now);
      return { code, expiresAt };
    }
    throw new Error('No free code');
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
    const target = await this.lookUp<CodeTarget>(`code:${code}`, address, now);
    return typeof target === 'string' ? target : { teamId: target.teamId, secret: target.secret };
  }

  /** The seats an app code stands for, or why not, as `resolve` does. Doesn't use the code up. */
  async resolveForApp(
    code: string,
    address: string,
    now: number,
  ): Promise<HeldSeat[] | 'unknown' | 'wait'> {
    const target = await this.lookUp<AppCodeTarget>(`app:${code}`, address, now);
    return typeof target === 'string' ? target : target.seats;
  }

  /** Uses an app code up. False if something else got there first. */
  async useForApp(code: string): Promise<boolean> {
    return this.ctx.storage.delete(`app:${code}`);
  }

  private async lookUp<Target extends { expiresAt: number }>(
    key: string,
    address: string,
    now: number,
  ): Promise<Target | 'unknown' | 'wait'> {
    const triesKey = `tries:${address}`;
    const tries = await this.ctx.storage.get<TryCount>(triesKey);
    if (!mayTry(tries, now)) return 'wait';
    const target = await this.ctx.storage.get<Target>(key);
    if (target && target.expiresAt > now) return target;
    await this.ctx.storage.put(triesKey, countWrong(tries, now));
    await this.sweepLater(now);
    return 'unknown';
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    const stale: string[] = [];
    for (const [key, value] of await this.ctx.storage.list<
      CodeTarget | AppCodeTarget | TryCount
    >()) {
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
export interface Arrival extends PairArrival {
  teamId: string;
  date: IsoDate;
  /** A practice game's puzzle, by index into the practice pool. */
  practice?: number;
  /** An extra game: its number, its puzzle by index into their pool, and who goes first. */
  extra?: { n: number; puzzle: number; by: Seat };
}

export const arrivalRequest = (request: Request, arrival: Arrival) => pairArrival(request, arrival);

export class GameRoom extends PairRoom<Env, RoomRecord, Arrival, ClientMessage, ServerMessage> {
  protected override begin({ teamId, date, practice, extra }: Arrival): RoomRecord | null {
    const puzzle = extra
      ? extraPuzzle(extra.puzzle)
      : practice !== undefined
        ? practicePuzzle(practice)
        : puzzleOn(date);
    return puzzle
      ? newRoom(teamId, date, puzzle, { practice: practice !== undefined, extra })
      : null;
  }

  protected override read(data: string): ClientMessage | null {
    return parseClientMessage(data);
  }

  protected override viewMessage(room: RoomRecord, seat: Seat, team: TeamView): ServerMessage {
    return viewMessage(room, seat, team);
  }

  protected override async mayMessage(
    address: string,
    message: ClientMessage | null,
  ): Promise<boolean> {
    // Counted apart, so typing never uses up what moves need.
    if (message?.type !== 'spelling') return spend(this.env, address);
    if (this.env.RATE_LIMITS === 'off') return true;
    return (await this.env.TYPING_LIMIT.limit({ key: address })).success;
  }

  protected override passing(message: ClientMessage): boolean {
    return message.type === 'spelling';
  }

  /** `seat`'s view of the game, for the start screen, or null if nobody has opened it yet. */
  peek(seat: Seat): PlayerView | null {
    const room = this.game;
    return room ? viewFor(room.state, seat, room.gaveUp) : null;
  }

  /** The finished game's best hint, or null if no hint told anything or it's still going. */
  bestHint(): AnsweredHint | null {
    const room = this.game;
    // Never before the game is over: the answer is one of the day's words.
    const best = room && isOver(room) ? bestHint(room.state.turns) : null;
    if (!room || !best) return null;
    return { ...best, answer: secretFor(room.state.puzzle, partnerOf(best.hint.seat)).word };
  }

  /** The finished game's summary, or null if there's no game or it's still going. */
  summary(): GameSummary | null {
    const room = this.game;
    return room && isDaily(room) ? summarize(room.date, room.state, room.gaveUp) : null;
  }

  protected override async play(
    room: RoomRecord,
    seat: Seat,
    message: ClientMessage,
    ws: WebSocket,
  ): Promise<void> {
    if (message.type === 'spelling') {
      if (mayShowSpelling(room, seat, message)) this.sendTo(partnerOf(seat), message);
      return;
    }
    const outcome = judge(room, seat, message, lexicon);
    if (outcome.kind === 'refused') {
      this.send(ws, outcome.reply);
      return;
    }
    const next = outcome.room;
    await this.save(next);
    if (!begun(room) && begun(next) && isDaily(next)) this.countStart(next);
    if (firstExtraTurn(room, next, seat)) this.countTry(next, seat);
    // Before the phones hear the game is over, so stats they ask for include it.
    // Practice and extra games never count.
    const summary = this.summary();
    if (summary) await this.recordForTeam(next.teamId, summary);
    if (next.extra !== undefined && isOver(next)) {
      await this.env.TEAMS.getByName(next.teamId).finishExtra(next.extra);
    }
    this.broadcast();
    this.tellPartner(seat, message.type);
  }

  /**
   * Notifies the partner of what `from` just did, if they aren't looking. Not
   * awaited: neither phone waits on a push service.
   */
  private tellPartner(from: Seat, message: ClientMessage['type']): void {
    const room = this.game;
    const to = partnerOf(from);
    const text = room && noticeAfter(room, from, message, this.names, this.looking(to));
    if (!text) return;
    const turns = room.state.turns.length;
    inBackground(this.ctx, 'Couldn’t notify the partner', async () => {
      const sent = await this.env.TEAMS.getByName(room.teamId).notify(to, {
        ...text,
        path: gamePath(room),
        tag:
          room.teamId +
          (room.extra === undefined ? room.date.replaceAll('-', '') : `x${room.extra}`),
      });
      // Only if it's still the turn they were told about.
      if (!sent || message === 'reveal' || this.game?.state.turns.length !== turns) return;
      await this.save({ ...this.game, notified: true });
      this.broadcast();
    });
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
    inBackground(this.ctx, 'Couldn’t count the game as started', () =>
      this.env.TEAMS.getByName(teamId).began(date),
    );
  }

  private countTry({ teamId, extra }: RoomRecord, seat: Seat): void {
    if (extra === undefined) return;
    inBackground(this.ctx, 'Couldn’t count the extra game', () =>
      this.env.TEAMS.getByName(teamId).playedExtra(extra, seat),
    );
  }
}
