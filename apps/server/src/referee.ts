/**
 * The referee for one team's game on one day: the GameRoom Durable Object's
 * rules, as pure functions so they're tested without a runtime. The object
 * itself only stores the record, holds the sockets, and sends what this says.
 */

import {
  currentSeat,
  firstSeatOn,
  addDays,
  daysBetween,
  applyMove,
  countsAsTurn,
  gameStatus,
  moveNumber,
  partnerOf,
  newGame,
  viewFor,
  type ClientMessage,
  type GameState,
  type IsoDate,
  type Lexicon,
  type PlayerView,
  type Puzzle,
  type Seat,
  type ServerMessage,
  type Spelling,
  type TeamView,
} from '@two-down/game';
import { todayIn } from '@two-down/pair/server';
import type { TeamRecord } from './teams.ts';

/** What a room stores. The current state is the puzzle folded over its turns. */
export interface RoomRecord {
  version: 1;
  teamId: string;
  date: IsoDate;
  state: GameState;
  gaveUp: boolean;
  /** A seat that asked to reveal the words. The game ends only when the other agrees. */
  revealAsk?: Seat | null;
  /** A practice game: kept out of stats, and the one who started it goes first. */
  practice?: true;
  /** The one who started the team went first, with a hint sent along with the invite. */
  opening?: true;
  /** An extra game's number, from 1: kept out of stats, unless it came with an invite. */
  extra?: number;
  /** An extra game that an invite opened with. It counts like a day's. */
  invite?: true;
  /** The pair were on another team already, so the game is over there now, and closed here. */
  moved?: true;
  /** Whoever's turn it is wasn't looking, so they were sent a notification. */
  notified?: boolean;
}

// As on one phone: a pair can play on past the 9-turn cap, and the real total counts.
const MAX_TURNS: number | null = null;

export function newRoom(
  teamId: string,
  date: IsoDate,
  puzzle: Puzzle,
  {
    practice = false,
    opening = false,
    extra,
    first,
  }: {
    practice?: boolean;
    opening?: boolean;
    extra?: { n: number; by: Seat; invite?: true | undefined } | undefined;
    /** Who goes first, when it isn't the day that says. */
    first?: Seat | undefined;
  } = {},
): RoomRecord {
  const firstSeat = extra ? extra.by : (first ?? (practice || opening ? 1 : firstSeatOn(date)));
  return {
    version: 1,
    teamId,
    date,
    state: newGame(puzzle, { firstSeat, maxTurns: MAX_TURNS }),
    gaveUp: false,
    ...(practice && { practice: true as const }),
    ...(opening && { opening: true as const }),
    ...(extra && { extra: extra.n }),
    ...(extra?.invite && { invite: true as const }),
  };
}

/** Whether this game counts toward stats: the pair's game for the day, or the one an invite opened with. */
export const counts = (room: RoomRecord) =>
  !room.practice && (room.extra === undefined || room.invite === true);

/** The same game with the seats the other way round, for a team where they sit that way. */
export function flipped(room: RoomRecord): RoomRecord {
  const { state } = room;
  const flip = <T>(sides: Record<Seat, T>): Record<Seat, T> => ({ 1: sides[2], 2: sides[1] });
  return {
    ...room,
    ...(room.revealAsk && { revealAsk: partnerOf(room.revealAsk) }),
    state: {
      ...state,
      puzzle: { ...state.puzzle, words: [state.puzzle.words[1], state.puzzle.words[0]] },
      firstSeat: partnerOf(state.firstSeat),
      hands: flip(state.hands),
      solved: flip(state.solved),
      turns: state.turns.map((turn) => ({ ...turn, seat: partnerOf(turn.seat) })),
    },
  };
}

/** Whether this move was `seat`'s first turn in an extra game: they've now tried one. */
export function firstExtraTurn(before: RoomRecord, after: RoomRecord, seat: Seat): boolean {
  const took = (room: RoomRecord) => room.state.turns.some((t) => t.seat === seat);
  return after.extra !== undefined && !after.invite && !took(before) && took(after);
}

/**
 * Whether this move was `seat`'s second turn in a game that goes on. Passing
 * isn't a turn, and finishing the game says more than this does.
 */
export function secondTurn(before: RoomRecord, after: RoomRecord, seat: Seat): boolean {
  const took = (room: RoomRecord) =>
    room.state.turns.filter((t) => t.seat === seat && countsAsTurn(t)).length;
  return !after.practice && !isOver(after) && took(before) === 1 && took(after) === 2;
}

/** Whether the game has ended, solved or revealed. */
export const isOver = (room: RoomRecord) => room.gaveUp || gameStatus(room.state) !== 'playing';

/**
 * Whether the pair has begun: someone has moved since both were here. A hint
 * sent with the invite is played before that, so it doesn't count by itself.
 */
export function begun(room: RoomRecord): boolean {
  return room.state.turns.length > (room.opening ? 1 : 0);
}

/** Whether a game was started and left partway, so it's worth offering to finish. */
export function unfinished(view: PlayerView | null): view is PlayerView {
  return view !== null && view.turns.length > 0 && view.status !== 'won' && !view.gaveUp;
}

export type Outcome =
  /** The game changed: store `room`, then send every phone its new view. */
  | { kind: 'changed'; room: RoomRecord }
  /** Nothing changed: tell only the sender why. */
  | { kind: 'refused'; reply: Extract<ServerMessage, { type: 'refused' }> };

/** Judges one message from `seat`. */
export function judge(
  room: RoomRecord,
  seat: Seat,
  message: ClientMessage,
  lexicon: Lexicon,
): Outcome {
  // Not moves: the room deals with these itself.
  if (message.type === 'looking' || message.type === 'spelling' || message.type === 'knock') {
    return refuse('bad-message');
  }
  // A reveal can cross the winning guess on its way here; the win stands.
  if (isOver(room)) return refuse('game-over');

  // Revealing ends the game for both, so it takes both: one asks, the other agrees.
  if (message.type === 'reveal') {
    const ask = room.revealAsk ?? null;
    if (ask === seat) return refuse('already-asked');
    if (ask === null) return { kind: 'changed', room: { ...room, revealAsk: seat } };
    return { kind: 'changed', room: { ...room, gaveUp: true, revealAsk: null } };
  }
  if (message.type === 'keep-playing') {
    if ((room.revealAsk ?? null) === null) return refuse('already-asked');
    return { kind: 'changed', room: { ...room, revealAsk: null } };
  }

  // A move for a turn already played is a double tap or a stale screen.
  if (message.turn !== moveNumber(room.state)) return refuse('stale');

  const result = applyMove(room.state, seat, message.move, lexicon);
  if (!result.ok) return refuse(result.error, result.detail);
  return { kind: 'changed', room: { ...room, state: result.state, notified: false } };
}

function refuse(
  reason: Extract<ServerMessage, { type: 'refused' }>['reason'],
  detail?: string,
): Outcome {
  return {
    kind: 'refused',
    reply: detail === undefined ? { type: 'refused', reason } : { type: 'refused', reason, detail },
  };
}

/** Whether `seat`'s partner should hear how many letters they have down: only on their own turn. */
export function mayShowSpelling(room: RoomRecord, seat: Seat, { turn }: Spelling): boolean {
  return !isOver(room) && turn === moveNumber(room.state) && currentSeat(room.state) === seat;
}

/** What `seat`'s phone is sent: its own view and the team. */
export function viewMessage(room: RoomRecord, seat: Seat, team: TeamView): ServerMessage {
  return {
    type: 'view',
    date: room.date,
    ...(room.extra !== undefined && { extra: room.extra }),
    ...(room.invite && { invite: true as const }),
    view: viewFor(room.state, seat, room.gaveUp),
    team,
    revealAsk: room.revealAsk ?? null,
    notified: room.notified ?? false,
  };
}

/**
 * Which day's room a phone connects to. A phone asks for the room it was in,
 * so a reconnect just after midnight finds the game it had open. Today's
 * room is always allowed, and yesterday's only to resume a game that exists;
 * anything else gets today's.
 */
export async function roomDateFor(
  asked: string | null,
  today: IsoDate,
  yesterdayStarted: () => Promise<boolean>,
): Promise<IsoDate> {
  if (asked !== addDays(today, -1)) return today;
  return (await yesterdayStarted()) ? asked : today;
}

/** The name of a team's game room for one day. */
export const roomName = (teamId: string, date: IsoDate) => `${teamId}:${date}`;

/** The name of the room for a pair's extra game `n`. */
export const extraRoomName = (teamId: string, n: number) => `${teamId}:extra-${n}`;

/** The name of a pair's room for a game in the lab. It's in `LAB`, not `ROOMS`. */
export const labRoomName = (teamId: string, game: string) => `${teamId}:lab-${game}`;
export const isLabRoom = (name: string) => name.includes(':lab-');

/**
 * Every room a team may have used, up to `today`: its extra games, then its
 * days, newest first, then its games in the lab. A practice game has only the one.
 */
export function roomNames(team: TeamRecord, today: IsoDate): string[] {
  if (team.practice) return [roomName(team.id, team.practice.date)];
  // A day either side, since a phone can be in another time zone than the team.
  const from = addDays(todayIn(team.timeZone, new Date(team.createdAt)), -1);
  const to = addDays(today, 1);
  return [
    ...(team.extras ?? []).map((_, i) => extraRoomName(team.id, i + 1)),
    ...Array.from({ length: daysBetween(from, to) + 1 }, (_, i) =>
      roomName(team.id, addDays(to, -i)),
    ),
    ...(team.lab ?? []).map((game) => labRoomName(team.id, game)),
  ];
}

/** The most days of old games a team's stats will look back through, once. */
const BACKFILL_DAYS = 400;

/**
 * The days a team may have played before its stats were kept: from the day
 * it started (or `BACKFILL_DAYS` ago, if longer) through today, oldest first.
 */
export function backfillDays(startedOn: IsoDate, today: IsoDate): IsoDate[] {
  const span = Math.min(daysBetween(startedOn, today), BACKFILL_DAYS - 1);
  if (span < 0) return [];
  return Array.from({ length: span + 1 }, (_, i) => addDays(today, i - span));
}
