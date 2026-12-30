/**
 * The Durable Objects. The two behind a game are thin shells: what any pair's
 * game needs is in `@two-down/pair/objects`, and 2 Down's rules are in
 * `teams.ts` and `referee.ts`, which are tested on their own.
 *
 * - `Team`, one per team: the seats, the time zone, the open join link, and
 *   a summary of every finished game, for lifetime stats. It also picks the
 *   words for each game, so both players agree on them.
 * - `Player`, one per person: the puzzles they've been given (see player.ts).
 * - `GameRoom`, one per team per day: the game, refereed. Both phones hold a
 *   WebSocket to it.
 */

import { DurableObject } from 'cloudflare:workers';
import {
  addDays,
  firstSeatOn,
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
  type TidyRoom,
} from '@two-down/pair/objects';
import type { LabRoom } from './lab.ts';
import {
  alsoHeldBy,
  APP_CODE_LENGTH,
  type AppCodeTarget,
  CODE_TTL_MS,
  type CodeTarget,
  countWrong,
  type HeldSeat,
  mayTry,
  names,
  newSeatToken,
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
import { EXTRA_COUNT, lexicon, practicePuzzle, puzzleFrom } from './api.ts';
import {
  backfillDays,
  begun,
  counts,
  extraRoomName,
  isLabRoom,
  flipped,
  judge,
  mayShowSpelling,
  newRoom,
  roomName,
  roomNames,
  viewMessage,
  type RoomRecord,
  firstExtraTurn,
  secondTurn,
  isOver,
} from './referee.ts';
import type { Party } from './party-object.ts';
import type { LimitEnv } from './limits.ts';
import type { BotRow, ExtraRow, GameRow, PairRow, SoloRow } from './metrics.ts';
import {
  cameBackOn,
  newVisitor,
  oneVisitor,
  reach,
  type LandedRow,
  type Reached,
  type VisitorRow,
} from './funnel.ts';
import type { UpdatesEnv } from './updates.ts';
import {
  claimSeat,
  createTeam,
  finishOpening,
  withoutPlayer,
  type TeamRecord,
  finishedGames,
  finishExtra,
  extraKey,
  extrasLeft,
  openExtra,
  withDay,
  withExtra,
  withKnownTurns,
  seatsThatPlayed,
  type DayGame,
  type ExtraGame,
} from './teams.ts';
import { joinPlayers, samePlayer, type Player } from './player.ts';
import {
  dayKey,
  isDaily,
  ownKey,
  pairPool,
  pickFor,
  type GivenList,
  type Person,
  type PuzzleKey,
} from './words.ts';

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
  PLAYERS: DurableObjectNamespace<Player>;
  LAB: DurableObjectNamespace<LabRoom>;
  PARTY: DurableObjectNamespace<Party>;
  /**
   * Lets `pnpm practice:key` make, list and revoke practice keys, and
   * `pnpm metrics:link` open the metrics page. Unset: those routes don't exist.
   */
  PRACTICE_ADMIN_TOKEN?: string;
}

/** The part of an extra game that says which of the pair's own words it has. */
const ownNumber = (key: PuzzleKey) => ({ puzzle: Number(key.split(':')[1]) });

export class Team extends PairTeam<Env, TeamRecord> {
  protected override roomNames(team: TeamRecord, today: IsoDate): string[] {
    return roomNames(team, today);
  }

  protected override room(name: string): TidyRoom {
    return (isLabRoom(name) ? this.env.LAB : this.env.ROOMS).getByName(name);
  }

  protected override signNotice(service: string, site: string): Promise<string> {
    return this.env.PUSH.getByName('all').sign(service, site);
  }

  protected override withoutPlayer(team: TeamRecord, seat: Seat): TeamRecord {
    return withoutPlayer(team, seat);
  }

  /** A used practice link says nothing more: what the app would offer instead isn't practice. */
  override async closedLink(secret: string, now: number) {
    const closed = await super.closedLink(secret, now);
    return closed?.taken && (await this.load())?.practice ? null : closed;
  }

  /** The team, if `tokenHash` holds `seat` on it. Works out who has played, if that was never noted. */
  override async forSeat(seat: Seat, tokenHash: string): Promise<TeamRecord | null> {
    const team = await super.forSeat(seat, tokenHash);
    if (!team || team.knowTurns || team.practice) return team;
    const games = await this.ctx.storage.list<GameSummary>({ prefix: 'game:' });
    return this.change((t) => ({
      ...t,
      knowTurns: t.knowTurns ?? seatsThatPlayed(t, games.values()),
    }));
  }

  /** What's under way that takes more than one step, so the next thing can wait for it. */
  private last: Promise<unknown> = Promise.resolve();

  /**
   * Runs one thing at a time. Picking words means asking both players' lists,
   * and another phone's request could otherwise land in between.
   */
  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const mine = this.last.then(run);
    this.last = mine.catch(() => undefined);
    return mine;
  }

  /** Changes the team as it stands now, which may not be how it was a moment ago. */
  private async change(next: (team: TeamRecord) => TeamRecord): Promise<TeamRecord> {
    const team = await this.load();
    if (!team) throw new Error('No such team');
    const changed = next(team);
    if (changed !== team) await this.save(changed);
    return changed;
  }

  /** The list for each player on the team. A seat whose phone hasn't been back since lists began gets one. */
  private async people(): Promise<Person[]> {
    let team = await this.load();
    const ids: string[] = [];
    for (const seat of [1, 2] as const) {
      if (!team?.seats[seat]) continue;
      if (!team.players?.[seat]) {
        await this.bringList(seat, newSeatToken());
        team = await this.load();
      }
      const id = team?.players?.[seat];
      if (id) ids.push(id);
    }
    return ids.map((id) => this.env.PLAYERS.getByName(id));
  }

  /** Gives `seat` the list `id`, along with what this team knows they've been given. */
  private async bringList(seat: Seat, id: string): Promise<void> {
    const team = await this.load();
    if (!team) return;
    const at = Date.now();
    const given: GivenList = {};
    for (const n of team.seen?.[seat] ?? []) given[ownKey(n)] = { game: team.id, at };
    if (!team.days) {
      // Before lists, a room for the day was always on the day's puzzle.
      const today = todayIn(team.timeZone, new Date());
      for (const date of [today, addDays(today, -1)]) {
        const name = roomName(team.id, date);
        if (await this.env.ROOMS.getByName(name).started())
          given[dayKey(date)] = { game: name, at };
      }
    }
    await this.env.PLAYERS.getByName(id).add(given);
    await this.change((t) =>
      t.players?.[seat] ? t : { ...t, players: { ...t.players, [seat]: id } },
    );
  }

  /** The player in `seat` is `id`. If the team had them down as someone else, that's the same person. */
  async playedBy(seat: Seat, tokenHash: string, id: string): Promise<void> {
    await this.inTurn(async () => {
      const team = await this.forSeat(seat, tokenHash);
      if (!team || team.practice) return;
      const before = team.players?.[seat];
      if (before) await joinPlayers(this.env, before, id);
      else await this.bringList(seat, id);
    });
  }

  /**
   * `seat` has moved to a phone whose player is `id`, by a link anyone could
   * have opened. They're told which puzzles its player has had, and nothing
   * else about them. The two lists stay apart.
   */
  async seatMoved(seat: Seat, tokenHash: string, id: string): Promise<void> {
    await this.inTurn(async () => {
      const team = await this.forSeat(seat, tokenHash);
      if (!team || team.practice) return;
      const before = team.players?.[seat];
      if (!before) {
        await this.bringList(seat, id);
        return;
      }
      if (await samePlayer(this.env, before, id)) return;
      await this.env.PLAYERS.getByName(id).add(await this.env.PLAYERS.getByName(before).given());
      await this.change((t) => ({ ...t, players: { ...t.players, [seat]: id } }));
    });
  }

  /**
   * What the pair plays on `date`, picking it if neither has opened it yet.
   * Null if this team has just become part of another.
   */
  async dayGame(date: IsoDate): Promise<DayGame | null> {
    return this.inTurn(() => this.settleDay(date));
  }

  private async settleDay(date: IsoDate, first?: Seat): Promise<DayGame | null> {
    const team = await this.load();
    const known = team?.days?.[date];
    if (!team || team.moved) return null;
    if (known) return known;
    const name = roomName(team.id, date);
    const people = await this.people();
    // The day's puzzle was opened before players had lists.
    const begun = !team.days && (await this.env.ROOMS.getByName(name).started());
    const wanted = begun
      ? [dayKey(date)]
      : [dayKey(date), ...pairPool(EXTRA_COUNT, team.id)].filter((k) => puzzleFrom(k));
    const puzzle = begun ? dayKey(date) : await pickFor(people, wanted, name);
    const game: DayGame = { puzzle, ...(first && { first }) };
    await this.change((t) => withDay(t, date, game));
    return game;
  }

  /** Whether the pair's game on `date` is the day's puzzle, or would be if they opened it now. */
  async onDaysPuzzle(date: IsoDate): Promise<boolean> {
    const team = await this.load();
    const known = team?.days?.[date];
    if (known) return isDaily(known.puzzle);
    if (!team || !paired(team)) return team?.opening?.game === undefined;
    const name = roomName(team.id, date);
    const lists = await Promise.all((await this.people()).map((p) => p.given()));
    return lists.every((l) => l[dayKey(date)] === undefined || l[dayKey(date)]?.game === name);
  }

  /**
   * A new player has just taken `seat`. Holds the words of every game that's
   * going for them too. Any they've seen with someone else are swapped for
   * words new to both, and the newcomer goes first. A team with nothing going
   * gets its game for the day, with the newcomer going first: they have a hint
   * to give, and the sender may not be around.
   */
  async welcome(seat: Seat, today: IsoDate): Promise<TeamRecord | null> {
    return this.inTurn(async () => {
      const team = await this.load();
      const id = team?.players?.[seat];
      if (!team || !id) return team;
      const person = this.env.PLAYERS.getByName(id);

      for (const [i, game] of (team.extras ?? []).entries()) {
        const n = i + 1;
        if (game.over) continue;
        const name = extraRoomName(team.id, n);
        const held = await person.hold(extraKey(game), game.from ?? name);
        if (held) {
          await this.env.ROOMS.getByName(name).playedOn(game.date);
          continue;
        }
        const puzzle = await this.pickOwn(name);
        const words = puzzleFrom(puzzle);
        if (!words) continue;
        const fresh: ExtraGame = { ...game, ...ownNumber(puzzle), by: seat };
        delete fresh.day;
        delete fresh.from;
        await this.change((t) => ({
          ...t,
          extras: (t.extras ?? []).map((g, j) => (j === i ? fresh : g)),
        }));
        const room = newRoom(team.id, game.date, words, { extra: { n, ...fresh } });
        await this.env.ROOMS.getByName(name).replace(room, names(team));
      }

      for (const date of [addDays(today, -1), today]) {
        const game = team.days?.[date];
        const name = roomName(team.id, date);
        if (!game || !(await this.env.ROOMS.getByName(name).going())) continue;
        if (await person.hold(game.puzzle, name)) continue;
        const puzzle = await this.pickOwn(name);
        const words = puzzleFrom(puzzle);
        if (!words) continue;
        await this.change((t) => withDay(t, date, { puzzle, first: seat }));
        const room = newRoom(team.id, date, words, { first: seat });
        await this.env.ROOMS.getByName(name).replace(room, names(team));
      }

      const unplayed = !team.extras?.length && Object.keys(team.days ?? {}).length === 0;
      if (openExtra(team) === null && !team.opening && puzzleFrom(dayKey(today))) {
        const game = await this.settleDay(today, unplayed ? seat : undefined);
        const words = game && puzzleFrom(game.puzzle);
        const room = words && newRoom(team.id, today, words, { first: game.first });
        if (room) {
          await this.env.ROOMS.getByName(roomName(team.id, today)).open(room, names(team));
        }
      }
      return this.load();
    });
  }

  /** Words of the pair's own for `game`, new to both. */
  private async pickOwn(game: string): Promise<PuzzleKey> {
    const team = await this.load();
    return pickFor(await this.people(), pairPool(EXTRA_COUNT, team?.id ?? ''), game);
  }

  /**
   * Lets another token hold `seat`, for a phone whose team became this one at
   * `movedAt`. Not if someone has joined in that seat since: that signed out
   * every phone it had before.
   */
  async letIn(seat: Seat, tokenHash: string, movedAt = 0): Promise<boolean> {
    const team = await this.load();
    const holder = team?.seats[seat];
    if (!team || !holder || movedAt < (holder.since ?? 0)) return false;
    const next = alsoHeldBy(team, seat, holder.tokenHash, tokenHash);
    if (next) await this.save(next);
    return !!next;
  }

  /**
   * Takes in the games of another team that turned out to be the same two
   * people. `flip` says they sit the other way round there. Safe to repeat.
   */
  async takeIn(
    other: string,
    flip: boolean,
    today: IsoDate,
    now: number,
  ): Promise<TeamRecord | null> {
    const mine = await this.load();
    // Its own games, or a team that has gone into another itself: nothing to add here.
    if (!mine || mine.id === other || mine.moved) return mine;
    return this.inTurn(async () => {
      const stub = this.env.TEAMS.getByName(other);
      const id = (await this.load())?.id;
      if (id === undefined) return null;
      for (const { name, game } of await stub.handOver(id, flip, now)) {
        // The binding's types lose that a puzzle is exactly two words.
        const room = (await this.env.ROOMS.getByName(name).moveOut()) as RoomRecord | null;
        if (!room) continue;
        const by = flip ? partnerOf(game.by) : game.by;
        const team = await this.change((t) =>
          t.extras?.some((g) => g.from === game.from)
            ? t
            : withExtra(t, { ...game, by, date: today, invite: true }),
        );
        const n = (team.extras?.findIndex((g) => g.from === game.from) ?? 0) + 1;
        await this.env.ROOMS.getByName(extraRoomName(team.id, n)).open(
          {
            ...(flip ? flipped(room) : room),
            teamId: team.id,
            date: today,
            extra: n,
            invite: true,
          },
          names(team),
        );
        await this.env.ROOMS.getByName(name).tellMoved(team.id, n);
      }
      return this.load();
    });
  }

  /** The team this one became part of, if it has. */
  async movedTo(): Promise<string | null> {
    return (await this.load())?.moved?.team ?? null;
  }

  /** The other half of `takeIn`: marks this team as moved, and lists its games that are still going. */
  async handOver(
    to: string,
    flip: boolean,
    now: number,
  ): Promise<{ name: string; game: ExtraGame }[]> {
    return this.inTurn(async () => {
      const team = await this.change((t) =>
        t.moved ? t : { ...t, moved: { team: to, flip, at: now } },
      );
      await this.retire();
      const extras = (team.extras ?? []).flatMap((game, i) => {
        const name = extraRoomName(team.id, i + 1);
        return game.over ? [] : [{ name, game: { ...game, from: game.from ?? name } }];
      });
      const days = await Promise.all(
        Object.entries(team.days ?? {}).map(async ([date, { puzzle, first }]) => {
          const name = roomName(team.id, date);
          if (!(await this.env.ROOMS.getByName(name).going())) return [];
          const which = isDaily(puzzle) ? { puzzle: -1, day: date } : ownNumber(puzzle);
          return [{ name, game: { ...which, date, by: first ?? firstSeatOn(date), from: name } }];
        }),
      );
      return [...days.flat(), ...extras];
    });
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
    if (!paired(team)) {
      this.count(claimed.team, options.now, { reached: { step: 'joined', seats: [1, 2] } });
    }
    return claimed;
  }

  /**
   * Starts another game for `seat`'s pair, on words new to both, or finds the
   * one that's going. Null if they've had them all.
   */
  async startExtra(seat: Seat, tokenHash: string, date: IsoDate): Promise<TeamRecord | null> {
    return this.inTurn(async () => {
      const team = await this.forSeat(seat, tokenHash);
      if (!team || !paired(team) || team.practice || team.moved || EXTRA_COUNT < 1) return null;
      if (openExtra(team) !== null) return team;
      if (extrasLeft(team) === 0) return null;
      const name = extraRoomName(team.id, (team.extras?.length ?? 0) + 1);
      const puzzle = await this.pickOwn(name);
      return this.change((t) => withExtra(t, { ...ownNumber(puzzle), date, by: seat }));
    });
  }

  /** Notes that the pair has opened a game in the lab. False if `tokenHash` doesn't hold `seat`. */
  async openedLab(seat: Seat, tokenHash: string, game: string): Promise<boolean> {
    if (!(await this.forSeat(seat, tokenHash))) return false;
    await this.change((t) => (t.lab?.includes(game) ? t : { ...t, lab: [...(t.lab ?? []), game] }));
    return true;
  }

  async finishExtra(n: number): Promise<void> {
    const team = await this.load();
    if (!team) return;
    await this.save(withKnownTurns(finishExtra(team, n), [1, 2]));
    if (team.extras?.[n - 1]?.invite) return;
    this.count(team, team.createdAt, { extra: { n, played1: 0, played2: 0, finished: 1 } });
  }

  /** Counts `seat` as having tried extra game `n` for metrics, on their first turn in it. */
  async playedExtra(n: number, seat: Seat): Promise<void> {
    const team = await this.load();
    if (!team) return;
    const played1 = seat === 1 ? 1 : 0;
    const played2 = seat === 2 ? 1 : 0;
    this.count(team, team.createdAt, { extra: { n, played1, played2, finished: 0 } });
  }

  /** Counts `seat` as having taken more than one turn in a game. */
  async tookTurns(seat: Seat): Promise<void> {
    if (!(await this.load())) return;
    const team = await this.change((t) => withKnownTurns(t, [seat]));
    this.count(team, team.createdAt, { reached: { step: 'turns', seats: [seat] } });
  }

  /**
   * Keeps a finished game's summary. One game a day counts: the day's own, or
   * until that's done, the one an invite opened with, which is extra game `extra`.
   * `players` are the seats that took a turn in it, if it has only just finished.
   */
  async record(summary: GameSummary, extra?: number, players: Seat[] = []): Promise<void> {
    const key = `game:${summary.date}`;
    if (extra !== undefined && (await this.ctx.storage.get(key))) return;
    await this.ctx.storage.put(key, { ...summary, ...(extra !== undefined && { extra }) });
    if (!(await this.load())) return;
    const team = await this.change((t) => withKnownTurns(finishOpening(t, summary.date), players));
    this.count(team, team.createdAt, {
      game: summary,
      reached: { step: 'finished', seats: players },
    });
  }

  /** Counts today's game for metrics, once its first turn is played. */
  async began(date: IsoDate): Promise<void> {
    const team = await this.load();
    if (team) this.count(team, team.createdAt, { game: { date, turns: null, result: null } });
  }

  /**
   * Tells Metrics about this pair, without holding up the game. The first
   * time, it sends every finished game on file, so pairs from before metrics
   * bring their history. A missed count is logged and never blocks play.
   */
  private count(
    team: TeamRecord,
    pairedAt: number,
    {
      game,
      extra,
      reached,
    }: {
      game?: Omit<GameRow, 'team'>;
      extra?: Omit<ExtraRow, 'team'>;
      /** What the players in `seats` have done, for the funnel. */
      reached?: { step: Reached['step']; seats: Seat[] };
    },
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
      const players = (reached?.seats ?? []).flatMap((seat) => team.players?.[seat] ?? []);
      await this.env.METRICS.getByName('all').count(
        { team: team.id, paired: day },
        games,
        extras,
        reached && { players, step: reached.step, date: todayIn(team.timeZone, new Date()) },
      );
      if (first) await this.ctx.storage.put('counted', true);
    };
    inBackground(this.ctx, 'Couldn’t count for metrics', send);
  }

  /**
   * The summary of every finished game that counts, by `game:` and its date. The
   * first time, it gathers earlier games from their rooms: ones finished before
   * stats were kept, or before a summary said whose hint was best.
   */
  private async summaries(team: TeamRecord, today: IsoDate) {
    if (!(await this.ctx.storage.get<boolean>('backfilledBest'))) {
      const startedOn = todayIn(team.timeZone, new Date(team.createdAt));
      for (const date of backfillDays(startedOn, today)) {
        const summary = await this.env.ROOMS.getByName(roomName(team.id, date)).summary();
        if (summary) await this.record(summary);
      }
      await this.ctx.storage.put('backfilledBest', true);
    }
    return this.ctx.storage.list<GameSummary & { extra?: number }>({ prefix: 'game:' });
  }

  /** Which games the pair has finished, extra ones too, a page at a time (see `finishedGames`). */
  async finished(
    today: IsoDate,
    after: string | null,
  ): Promise<ReturnType<typeof finishedGames> | null> {
    const team = await this.load();
    if (!team) return null;
    // An invite's game is among the extra ones already.
    const days = [...(await this.summaries(team, today)).values()].flatMap((g) =>
      g.extra === undefined ? [g.date] : [],
    );
    return finishedGames(team, days, after);
  }

  /**
   * The team's lifetime stats, as of `today` in its time zone. The best hint
   * ever comes from its game's room, as summaries hold no letters.
   */
  async stats(today: IsoDate): Promise<LifetimeStats | null> {
    const team = await this.load();
    if (!team) return null;
    const games = await this.summaries(team, today);
    const totals = teamStats([...games.values()], today);
    const day = totals.bestHintOn;
    const extra = day === null ? undefined : games.get(`game:${day}`)?.extra;
    const best =
      day === null
        ? null
        : await this.env.ROOMS.getByName(
            extra === undefined ? roomName(team.id, day) : extraRoomName(team.id, extra),
          ).bestHint();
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
 * (see metrics.ts), and one per new player for its funnel (see funnel.ts). One object for every team, so they can be counted together.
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
      CREATE TABLE IF NOT EXISTS solo_days (
        player TEXT NOT NULL, date TEXT NOT NULL,
        played INTEGER NOT NULL, cleared INTEGER NOT NULL, inOne INTEGER NOT NULL,
        PRIMARY KEY (player, date)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS bot_days (
        player TEXT NOT NULL, date TEXT NOT NULL, started INTEGER NOT NULL,
        finished INTEGER NOT NULL, solved INTEGER NOT NULL, turns INTEGER NOT NULL,
        PRIMARY KEY (player, date)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS landed (
        date TEXT NOT NULL, invited INTEGER NOT NULL, people INTEGER NOT NULL,
        PRIMARY KEY (date, invited)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS visitors (
        player TEXT PRIMARY KEY, landed TEXT NOT NULL, invited INTEGER NOT NULL,
        joined INTEGER NOT NULL, turns INTEGER NOT NULL, finished TEXT,
        nextDay INTEGER NOT NULL, weekLater INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS same_player (
        player TEXT PRIMARY KEY, keeper TEXT NOT NULL
      ) WITHOUT ROWID;
    `);
  }

  /** Safe to repeat, and in any order: a game that finished never goes back to unfinished. */
  count(
    pair: PairRow,
    games: readonly GameRow[],
    extras: readonly ExtraRow[] = [],
    reached?: Reached,
  ): void {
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
    for (const player of reached?.players ?? []) {
      if (reached) this.changeVisitor(player, (row) => reach(row, reached));
    }
  }

  /** Someone opened the site for the first time. */
  landed(date: IsoDate, invited: 0 | 1): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO landed (date, invited, people) VALUES (?, ?, 1)
       ON CONFLICT DO UPDATE SET people = people + 1`,
      date,
      invited,
    );
  }

  /** Someone whose first visit was counted has started a game, or `joined` one. */
  entered(player: string, landed: IsoDate, invited: 0 | 1, joined: 0 | 1): void {
    const id = this.keeper(player);
    if (!this.visitor(id)) this.saveVisitor(newVisitor(id, landed, invited, joined));
    else if (joined) this.changeVisitor(id, (row) => reach(row, { step: 'joined', date: landed }));
  }

  /** A player opened the site on `date`. */
  visited(player: string, date: IsoDate): void {
    this.changeVisitor(player, (row) => cameBackOn(row, date));
  }

  /** `gone` and `keeper` are one person, known as `keeper` from now on (see `joinPlayers`). */
  samePerson(gone: string, keeper: string): void {
    const { sql } = this.ctx.storage;
    const row = this.visitor(gone);
    const kept = this.visitor(keeper);
    sql.exec('INSERT OR REPLACE INTO same_player (player, keeper) VALUES (?, ?)', gone, keeper);
    if (!row) return;
    sql.exec('DELETE FROM visitors WHERE player = ?', gone);
    this.saveVisitor(kept ? oneVisitor(keeper, row, kept) : { ...row, player: keeper });
  }

  /** The id that `player`'s row is under. */
  private keeper(player: string): string {
    const [same] = this.ctx.storage.sql
      .exec<{ keeper: string }>('SELECT keeper FROM same_player WHERE player = ?', player)
      .toArray();
    return same ? this.keeper(same.keeper) : player;
  }

  private visitor(player: string): VisitorRow | undefined {
    return this.ctx.storage.sql
      .exec<Row<VisitorRow>>('SELECT * FROM visitors WHERE player = ?', player)
      .toArray()[0];
  }

  /** Changes a player's row, if they're in the funnel. */
  private changeVisitor(player: string, next: (row: VisitorRow) => VisitorRow): void {
    const row = this.visitor(this.keeper(player));
    if (!row) return;
    const changed = next(row);
    if (changed !== row) this.saveVisitor(changed);
  }

  private saveVisitor(row: VisitorRow): void {
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO visitors
       (player, landed, invited, joined, turns, finished, nextDay, weekLater)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      row.player,
      row.landed,
      row.invited,
      row.joined,
      row.turns,
      row.finished,
      row.nextDay,
      row.weekLater,
    );
  }

  /** Adds to a player's day in Down to one. Words cleared add up, so each is only sent once. */
  countSolo({ player, date, played, cleared, inOne }: SoloRow): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO solo_days (player, date, played, cleared, inOne) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET played = max(played, excluded.played),
       cleared = cleared + excluded.cleared,
       inOne = inOne + excluded.inOne`,
      player,
      date,
      played,
      cleared,
      inOne,
    );
  }

  /** Adds to a player's day of games with the bot. */
  countBot({ player, date, started, finished, solved, turns }: BotRow): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO bot_days (player, date, started, finished, solved, turns) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET started = started + excluded.started,
       finished = finished + excluded.finished,
       solved = solved + excluded.solved,
       turns = turns + excluded.turns`,
      player,
      date,
      started,
      finished,
      solved,
      turns,
    );
  }

  rows(): {
    pairs: PairRow[];
    games: GameRow[];
    extras: ExtraRow[];
    solo: SoloRow[];
    bot: BotRow[];
    landed: LandedRow[];
    visitors: VisitorRow[];
  } {
    const { sql } = this.ctx.storage;
    return {
      pairs: sql.exec<Row<PairRow>>('SELECT team, paired FROM pairs').toArray(),
      games: sql.exec<Row<GameRow>>('SELECT team, date, turns, result FROM games').toArray(),
      extras: sql
        .exec<Row<ExtraRow>>('SELECT team, n, played1, played2, finished FROM extras')
        .toArray(),
      solo: sql
        .exec<Row<SoloRow>>('SELECT player, date, played, cleared, inOne FROM solo_days')
        .toArray(),
      bot: sql
        .exec<Row<BotRow>>('SELECT player, date, started, finished, solved, turns FROM bot_days')
        .toArray(),
      landed: sql.exec<Row<LandedRow>>('SELECT date, invited, people FROM landed').toArray(),
      visitors: sql.exec<Row<VisitorRow>>('SELECT * FROM visitors').toArray(),
    };
  }
}

/** What the Worker tells a room about the phone it's connecting. */
export interface Arrival extends PairArrival {
  teamId: string;
  date: IsoDate;
  /** A practice game's puzzle, by index into the practice pool. */
  practice?: number;
  /** What the pair plays that day, once both are on the team. */
  day?: DayGame;
  /** An extra game, and its number. */
  extra?: ExtraGame & { n: number };
}

export const arrivalRequest = (request: Request, arrival: Arrival) => pairArrival(request, arrival);

export class GameRoom extends PairRoom<Env, RoomRecord, Arrival, ClientMessage, ServerMessage> {
  protected override begin({ teamId, date, practice, day, extra }: Arrival): RoomRecord | null {
    const key = extra ? extraKey(extra) : day?.puzzle;
    const puzzle = practice === undefined ? key && puzzleFrom(key) : practicePuzzle(practice);
    return puzzle
      ? newRoom(teamId, date, puzzle, {
          practice: practice !== undefined,
          extra,
          first: day?.first,
        })
      : null;
  }

  /** Whether there's a game here that isn't over. */
  going(): boolean {
    return this.game !== null && !isOver(this.game);
  }

  /** The invite was opened on `date`, so that's the day its game counts for. */
  async playedOn(date: IsoDate): Promise<void> {
    if (this.game?.invite && this.game.date !== date) await this.save({ ...this.game, date });
  }

  /** Closes the game here and hands it over, to go on in another team's room. Null if there's none. */
  async moveOut(): Promise<RoomRecord | null> {
    const room = this.game;
    if (!room) return null;
    if (!room.moved) await this.save({ ...room, moved: true });
    const open = { ...room };
    delete open.moved;
    return open;
  }

  /** Sends any phone still open here on to where the game went. */
  tellMoved(team: string, extra: number): void {
    for (const seat of [1, 2] as const) this.sendTo(seat, { type: 'game-moved', team, extra });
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
    // Counted apart, so typing and knocking never use up what moves need.
    if (!message || !this.passing(message)) return spend(this.env, address);
    if (this.env.RATE_LIMITS === 'off') return true;
    return (await this.env.TYPING_LIMIT.limit({ key: address })).success;
  }

  protected override passing(message: ClientMessage): boolean {
    return message.type === 'spelling' || message.type === 'knock';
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
    if (!room || !counts(room)) return null;
    const { state } = room;
    return summarize(room.date, state, room.gaveUp, state.puzzle.words[1].word.length);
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
    if (message.type === 'knock') {
      const to = partnerOf(seat);
      if (!isOver(room) && this.looking(to)) this.sendTo(to, message);
      return;
    }
    // It goes on in another room, and the phone is on its way there.
    if (room.moved) return;
    const outcome = judge(room, seat, message, lexicon);
    if (outcome.kind === 'refused') {
      this.send(ws, outcome.reply);
      return;
    }
    await this.played(room, outcome.room, seat, message);
  }

  /**
   * A friend took `seat` with their answer to the invite's hint already spelled. The sender's
   * phone hears of both at once, so it goes straight to its turn. If the answer can't be played,
   * as when the words had to change, they've still joined.
   */
  async joinedWith(names: TeamView['names'], seat: Seat, message: ClientMessage): Promise<void> {
    const room = this.game;
    const outcome = room && !room.moved ? judge(room, seat, message, lexicon) : null;
    if (!room || outcome?.kind !== 'changed') {
      await this.refresh(names);
      return;
    }
    await this.setNames(names);
    await this.played(room, outcome.room, seat, message);
  }

  /** Stores the game after `seat`'s move, and tells everyone who should hear of it. */
  private async played(
    room: RoomRecord,
    next: RoomRecord,
    seat: Seat,
    message: ClientMessage,
  ): Promise<void> {
    await this.save(next);
    if (!begun(room) && begun(next) && counts(next)) this.countStart(next);
    if (firstExtraTurn(room, next, seat)) this.countTry(next, seat);
    if (secondTurn(room, next, seat)) this.countTurns(next, seat);
    // Before the phones hear the game is over, so stats they ask for include it.
    // Practice and extra games never count.
    const summary = this.summary();
    if (summary) await this.recordForTeam(next, summary);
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

  private async recordForTeam(
    { teamId, extra, state }: RoomRecord,
    summary: GameSummary,
  ): Promise<void> {
    const players = ([1, 2] as const).filter((seat) => state.turns.some((t) => t.seat === seat));
    try {
      await this.env.TEAMS.getByName(teamId).record(summary, extra, players);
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

  private countTurns({ teamId }: RoomRecord, seat: Seat): void {
    inBackground(this.ctx, 'Couldn’t count the turns', () =>
      this.env.TEAMS.getByName(teamId).tookTurns(seat),
    );
  }

  private countTry({ teamId, extra }: RoomRecord, seat: Seat): void {
    if (extra === undefined) return;
    inBackground(this.ctx, 'Couldn’t count the extra game', () =>
      this.env.TEAMS.getByName(teamId).playedExtra(extra, seat),
    );
  }
}
