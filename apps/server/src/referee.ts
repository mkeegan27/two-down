/**
 * The referee for one team's game on one day: the GameRoom Durable Object's
 * rules, as pure functions so they're tested without a runtime. The object
 * itself only stores the record, holds the sockets, and sends what this says.
 */

import {
  applyMove,
  newGame,
  puzzleNumber,
  turnNumber,
  viewFor,
  type ClientMessage,
  type GameState,
  type IsoDate,
  type Lexicon,
  type Puzzle,
  type Seat,
  type ServerMessage,
  type TeamView,
} from '@two-down/game';

/** What a room stores. The current state is the puzzle folded over its turns. */
export interface RoomRecord {
  version: 1;
  teamId: string;
  date: IsoDate;
  state: GameState;
  gaveUp: boolean;
}

// Playtesting, as on one phone: play on past the 9-turn cap and count the real total.
const MAX_TURNS: number | null = null;

/** Seat 1 goes first on odd-numbered puzzles and seat 2 on even ones, so it alternates daily. */
export function firstSeatOn(date: IsoDate): Seat {
  return (puzzleNumber(date)?.number ?? 1) % 2 === 1 ? 1 : 2;
}

export function newRoom(teamId: string, date: IsoDate, puzzle: Puzzle): RoomRecord {
  return {
    version: 1,
    teamId,
    date,
    state: newGame(puzzle, { firstSeat: firstSeatOn(date), maxTurns: MAX_TURNS }),
    gaveUp: false,
  };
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
  if (message.type === 'reveal') {
    if (room.gaveUp) return refuse('game-over');
    return { kind: 'changed', room: { ...room, gaveUp: true } };
  }

  if (room.gaveUp) return refuse('game-over');
  // A move for a turn already played is a double tap or a stale screen.
  if (message.turn !== turnNumber(room.state)) return refuse('stale');

  const result = applyMove(room.state, seat, message.move, lexicon);
  if (!result.ok) return refuse(result.error, result.detail);
  return { kind: 'changed', room: { ...room, state: result.state } };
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

/** What `seat`'s phone is sent: its own view and the team. */
export function viewMessage(room: RoomRecord, seat: Seat, team: TeamView): ServerMessage {
  return { type: 'view', date: room.date, view: viewFor(room.state, seat, room.gaveUp), team };
}
