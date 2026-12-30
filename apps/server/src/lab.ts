/**
 * The live room for games being tried out at /lab. One class runs them all:
 * each is only its rules (`@two-down/lab`), and the slot in `@two-down/pair`
 * plays by them. So trying another game changes nothing here, and needs no
 * new Durable Object class.
 *
 * A pair plays with the team they already have, and has one room per game. It
 * keeps the game they're on and nothing of the ones before.
 */

import { rulesOf } from '@two-down/lab';
import {
  deal,
  MAX_SLOT_MESSAGE,
  readSlotMessage,
  slotView,
  takeMessage,
  upToDate,
  type LookingMessage,
  type Seat,
  type SlotGame,
  type SlotMessage,
  type SlotRefusal,
  type SlotView,
  type TeamView,
} from '@two-down/pair';
import { pairArrival, PairRoom, type PairArrival } from '@two-down/pair/objects';
import { names, paired, sameOrigin, sha256, spend } from '@two-down/pair/server';
import { lexicon, notFound } from './api.ts';
import { error, seated } from './live.ts';
import type { Env } from './objects.ts';
import { labRoomName } from './referee.ts';

/** What the Worker tells a room about the phone it's connecting. */
interface LabArrival extends PairArrival {
  teamId: string;
  /** Which game, by its name in the lab. */
  game: string;
}

/** What a room stores: the game, and whose it is, which its deals come from. */
interface LabRecord extends SlotGame {
  teamId: string;
}

export class LabRoom extends PairRoom<
  Env,
  LabRecord,
  LabArrival,
  SlotMessage,
  SlotView | SlotRefusal
> {
  /** A game whose rules have changed starts over, and one that's gone from the lab isn't there. */
  protected override wake(stored: LabRecord): LabRecord | null {
    const rules = rulesOf(stored.name);
    return rules ? { ...upToDate(stored, rules, stored.teamId), teamId: stored.teamId } : null;
  }

  protected override begin({ teamId, game }: LabArrival): LabRecord | null {
    const rules = rulesOf(game);
    return rules ? { ...deal(game, rules, teamId, 1), teamId } : null;
  }

  protected override read(data: string): SlotMessage | LookingMessage | null {
    if (data.length > MAX_SLOT_MESSAGE) return null;
    let raw: unknown;
    try {
      raw = JSON.parse(data);
    } catch {
      return null;
    }
    return readLooking(raw) ?? readSlotMessage(raw);
  }

  protected override async play(
    game: LabRecord,
    seat: Seat,
    message: SlotMessage,
    ws: WebSocket,
  ): Promise<void> {
    const rules = rulesOf(game.name);
    if (!rules) return;
    const next = takeMessage(game, rules, game.teamId, seat, message, lexicon);
    if ('type' in next) {
      this.send(ws, next);
      return;
    }
    await this.save({ ...next, teamId: game.teamId });
    this.broadcast();
  }

  protected override viewMessage(game: LabRecord, seat: Seat, team: TeamView): SlotView {
    const rules = rulesOf(game.name);
    // `wake` and `begin` only let in games that have some.
    if (!rules) throw new Error(`No rules for ${game.name}`);
    return slotView(game, rules, seat, team);
  }

  /**
   * Moves have the bigger allowance that typing does. In a game where both
   * players move at once, a letter can be a move, and two phones on one wifi
   * share an address.
   */
  protected override async mayMessage(
    address: string,
    message: SlotMessage | null,
  ): Promise<boolean> {
    if (message?.type !== 'move') return spend(this.env, address);
    if (this.env.RATE_LIMITS === 'off') return true;
    return (await this.env.TYPING_LIMIT.limit({ key: address })).success;
  }

  protected override passing(): boolean {
    return false;
  }
}

function readLooking(raw: unknown): LookingMessage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { type, here } = raw as Record<string, unknown>;
  return type === 'looking' && typeof here === 'boolean' ? { type, here } : null;
}

/** GET /api/lab/<game>/room?team=<id>: the WebSocket to a pair's game. */
export async function handleLab(request: Request, env: Env): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/lab/')) return null;
  const game = /^\/api\/lab\/([a-z-]+)\/room$/.exec(pathname)?.[1];
  if (game === undefined || !rulesOf(game) || request.method !== 'GET') return notFound();
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return error(426, 'Expected a WebSocket');
  }
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  const { team, claim } = found;
  if (team.moved) return error(410, 'This team’s games are on another team now');
  if (!paired(team) || team.practice) return error(409, 'It takes a partner');
  if (!team.lab?.includes(game)) {
    // Before the room exists, so a player who leaves is always taken out of it.
    const stub = env.TEAMS.getByName(team.id);
    if (!(await stub.openedLab(claim.seat, await sha256(claim.token), game))) {
      return error(401, 'No team on this phone');
    }
  }
  const arrival: LabArrival = { teamId: team.id, game, seat: claim.seat, names: names(team) };
  return env.LAB.getByName(labRoomName(team.id, game)).fetch(pairArrival(request, arrival));
}
