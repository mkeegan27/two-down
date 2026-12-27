/**
 * One player's list of the puzzles they've been given, with any partner, so
 * no two of their games ever share one, and their scores in Down to one, the
 * solo game. It's kept apart from their teams
 * because each of those only knows about one partner.
 *
 * There are no accounts. A phone gets a random token in a cookie, and the
 * list goes by the token's hash. Each team notes whose list goes with each
 * seat. When an iPhone's Home Screen app takes its player's code, the two
 * lists become one: the one with the later id empties into the other, and
 * passes on whatever it's asked from then on. A link that moves a seat to a
 * new phone isn't proof enough of who's holding it for that. The new phone
 * only copies the puzzles that seat's player has had.
 */

import { DurableObject } from 'cloudflare:workers';
import { mergeWords, type IsoDate, type SoloWord } from '@two-down/game';
import {
  cleanTimeZone,
  cookieValue,
  newSeatToken,
  privateCookie,
  seatsFromRequest,
  sha256,
  todayIn,
} from '@two-down/pair/server';
import type { Env } from './objects.ts';
import type { Given, GivenList, Person, PuzzleKey } from './words.ts';

const PLAYER_COOKIE = 'player';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A list nobody has used for this long is deleted. Browsers forget the cookie after as long. */
const IDLE_MS = 400 * 24 * 60 * 60 * 1000;
/** How stale the note of when it was last used may get, to save on writes. */
const ACTIVE_MS = 7 * 24 * 60 * 60 * 1000;

const GIVEN = 'given:';

/** A word cleared in Down to one. What the word is goes by its id. */
export type SoloScore = Pick<SoloWord, 'id' | 'bests'>;

export class Player extends DurableObject<Env> implements Person {
  /** The list this one has become part of, or null while it stands on its own. */
  private async other() {
    await this.used();
    const id = await this.ctx.storage.get<string>('sameAs');
    return id === undefined ? null : this.env.PLAYERS.getByName(id);
  }

  private async used(): Promise<void> {
    const now = Date.now();
    if (now - ((await this.ctx.storage.get<number>('active')) ?? 0) < ACTIVE_MS) return;
    await this.ctx.storage.put('active', now);
    await this.ctx.storage.setAlarm(now + IDLE_MS);
  }

  private async list(): Promise<GivenList> {
    const all = await this.ctx.storage.list<Given>({ prefix: GIVEN });
    return Object.fromEntries([...all].map(([key, given]) => [key.slice(GIVEN.length), given]));
  }

  private get(key: PuzzleKey): Promise<Given | undefined> {
    return this.ctx.storage.get<Given>(GIVEN + key);
  }

  async given(): Promise<GivenList> {
    const other = await this.other();
    return other ? other.given() : this.list();
  }

  async hold(key: PuzzleKey, game: string, again?: number): Promise<boolean> {
    const other = await this.other();
    if (other) return other.hold(key, game, again);
    const had = await this.get(key);
    if (had && had.game !== game && had.at !== again) return false;
    // Coming back to the same game leaves the list as it is.
    if (had?.game !== game) {
      await this.ctx.storage.put(GIVEN + key, { game, at: Date.now() } satisfies Given);
    }
    return true;
  }

  async letGo(key: PuzzleKey, game: string, before?: Given): Promise<void> {
    const other = await this.other();
    if (other) return other.letGo(key, game, before);
    if ((await this.get(key))?.game !== game) return;
    if (before) await this.ctx.storage.put(GIVEN + key, before);
    else await this.ctx.storage.delete(GIVEN + key);
  }

  /**
   * The words for a hint this player is about to send with an invite. Until
   * it's sent they keep the same ones, so leaving and coming back uses no more.
   */
  async opening(wanted: readonly PuzzleKey[]): Promise<PuzzleKey> {
    const other = await this.other();
    if (other) return other.opening(wanted);
    const waiting = await this.ctx.storage.get<PuzzleKey>('opening');
    if (waiting) return waiting;
    const list = await this.list();
    const key = wanted.reduce((a, b) => ((list[a]?.at ?? 0) <= (list[b]?.at ?? 0) ? a : b));
    await this.ctx.storage.put({
      opening: key,
      [GIVEN + key]: { game: 'opening', at: Date.now() } satisfies Given,
    });
    return key;
  }

  /** The hint for `key` is on its way, as `game`. False if those aren't the words they had. */
  async sent(key: PuzzleKey, game: string): Promise<boolean> {
    const other = await this.other();
    if (other) return other.sent(key, game);
    if ((await this.ctx.storage.get<PuzzleKey>('opening')) !== key) return false;
    await this.ctx.storage.delete('opening');
    await this.ctx.storage.put(GIVEN + key, { game, at: Date.now() } satisfies Given);
    return true;
  }

  /** Whose list this is now, given its own id. */
  async whose(id: string): Promise<string> {
    const next = await this.ctx.storage.get<string>('sameAs');
    return next === undefined ? id : this.env.PLAYERS.getByName(next).whose(next);
  }

  /** Adds puzzles from somewhere else. Where both have one, the later time stands. */
  async add(more: GivenList): Promise<void> {
    const other = await this.other();
    if (other) return other.add(more);
    const list = await this.list();
    for (const [key, given] of Object.entries(more) as [PuzzleKey, Given][]) {
      const had = list[key];
      if (!had || had.at < given.at) await this.ctx.storage.put(GIVEN + key, given);
    }
  }

  /** Words cleared in Down to one, in the order they first were. */
  async solo(): Promise<SoloScore[]> {
    const other = await this.other();
    return other ? other.solo() : this.scores();
  }

  private async scores(): Promise<SoloScore[]> {
    return (await this.ctx.storage.get<SoloScore[]>('solo')) ?? [];
  }

  /** Adds scores that have been checked, keeping the best of both. Says what they come to, and which words are new. */
  async addSolo(more: readonly SoloScore[]): Promise<{ scores: SoloScore[]; fresh: SoloScore[] }> {
    const other = await this.other();
    if (other) return other.addSolo(more);
    const had = await this.scores();
    const scores = mergeWords(had, more);
    await this.ctx.storage.put('solo', scores);
    return { scores, fresh: scores.filter(({ id }) => !had.some((w) => w.id === id)) };
  }

  /**
   * Empties this list into `id`'s, for good. False if it has already gone
   * into another. Nothing else is answered meanwhile, so no puzzle can be
   * given out while the lists are apart.
   */
  async become(id: string): Promise<boolean> {
    return this.ctx.blockConcurrencyWhile(async () => {
      if ((await this.ctx.storage.get<string>('sameAs')) !== undefined) return false;
      const list = await this.list();
      const scores = await this.scores();
      const keeper = this.env.PLAYERS.getByName(id);
      await keeper.add(list);
      if (scores.length > 0) await keeper.addSolo(scores);
      await this.ctx.storage.deleteAll();
      await this.ctx.storage.put('sameAs', id);
      await this.used();
      return true;
    });
  }

  override async alarm(): Promise<void> {
    const idleAt = ((await this.ctx.storage.get<number>('active')) ?? 0) + IDLE_MS;
    if (Date.now() < idleAt) await this.ctx.storage.setAlarm(idleAt);
    else await this.ctx.storage.deleteAll();
  }
}

/** Whether two ids are for one person. */
export async function samePlayer(env: Env, a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  const [x, y] = await Promise.all([a, b].map((id) => env.PLAYERS.getByName(id).whose(id)));
  return x === y;
}

/**
 * Makes two ids one person. The later id always goes into the earlier, so two
 * of these at once can't chase each other round in a circle.
 */
export async function joinPlayers(env: Env, a: string, b: string): Promise<void> {
  for (;;) {
    const ids = await Promise.all([a, b].map((id) => env.PLAYERS.getByName(id).whose(id)));
    const [keep = a, gone = b] = ids.sort();
    if (keep === gone) return;
    if (!(await env.PLAYERS.getByName(gone).become(keep))) continue;
    try {
      await env.METRICS.getByName('all').samePerson(gone, keep);
    } catch (cause) {
      console.error('Couldn’t count for metrics', cause);
    }
    return;
  }
}

/** Who a request is from. `cookie` is set if this phone has only now been given an id. */
export interface Caller {
  id: string;
  cookie: string | null;
}

function playerToken(request: Request): string | null {
  const known = cookieValue(request, PLAYER_COOKIE);
  return known && TOKEN.test(known) ? known : null;
}

/** Whether this phone says it has been given a player. */
export const hasPlayer = (request: Request) => playerToken(request) !== null;

/** The player this phone has been given, if it has one yet. */
export async function knownPlayer(request: Request): Promise<string | null> {
  const known = playerToken(request);
  return known && sha256(known);
}

/**
 * The player on this phone. One that has teams from before players had lists
 * brings them along, with what each team knows its player has been given.
 */
export async function callerOf(request: Request, env: Env): Promise<Caller> {
  const known = await knownPlayer(request);
  if (known !== null) return { id: known, cookie: null };
  const token = newSeatToken();
  const id = await sha256(token);
  await Promise.all(
    seatsFromRequest(request).map(async ({ teamId, seat, token: held }) =>
      env.TEAMS.getByName(teamId).playedBy(seat, await sha256(held), id),
    ),
  );
  return { id, cookie: privateCookie(PLAYER_COOKIE, token, new URL(request.url)) };
}

/** Adds the player's cookie to an answer, if they've just been given one. */
export function remember({ cookie }: Caller, response: Response): Response {
  if (cookie) response.headers.append('set-cookie', cookie);
  return response;
}

/** Who to count in the metrics, and the day it is where they are. Two phones that are one player count as one. */
export async function playerToday(
  request: Request,
  env: Env,
  now: Date,
  id: string,
): Promise<{ player: string; date: IsoDate }> {
  return {
    player: await env.PLAYERS.getByName(id).whose(id),
    date: todayIn(cleanTimeZone(request.cf?.timezone), now),
  };
}
