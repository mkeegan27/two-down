/**
 * The messages two phones and the server's game room trade over a WebSocket.
 * Both sides import these types, and the server parses every incoming message
 * with `parseClientMessage` before acting on it.
 */

import type {
  IsoDate,
  LookingMessage,
  RoomRefusal,
  SeatMovedMessage,
  TeamView,
} from '@two-down/pair';
import type { TileColor } from './color.ts';
import type { Move, MoveError } from './game.ts';
import type { Seat } from './index.ts';
import type { PlayerView } from './view.ts';

export type ClientMessage =
  /**
   * Play a move. `turn` is the `moveNumber` the phone believes is current, so
   * a double tap or a move sent from a stale screen is refused, not played twice.
   */
  | { type: 'move'; turn: number; move: Move }
  /**
   * Ask to give up and reveal both words, or agree to the partner's ask.
   * The game ends only once both players have sent it.
   */
  | { type: 'reveal' }
  /** Withdraw your ask to reveal, or turn down your partner's. */
  | { type: 'keep-playing' }
  | Spelling
  | Knock
  | LookingMessage;

/**
 * How many letters the player whose turn it is has down, and for what. Only
 * ever how many: which ones would tell their partner more than a hint may.
 * It's passed on as it comes and never kept.
 */
export interface Spelling {
  type: 'spelling';
  /** The `moveNumber` it's for. */
  turn: number;
  kind: 'hint' | 'guess';
  count: number;
}

/**
 * A tap on the table, to say "I'm here" while the partner is looking too.
 * It's passed on as it comes and never kept.
 */
export interface Knock {
  type: 'knock';
  /** Where on the screen, from 0 at the left to 100 at the right. */
  x: number;
  /** And from 0 at the top to 100 at the bottom. */
  y: number;
}

/** What `/api/team` tells a phone about the team it has a seat on. */
export interface TeamInfo {
  /** The team's id. Not a secret: acting for a team takes its seat cookie. */
  id: string;
  /** This phone's seat. */
  seat: Seat;
  /** Each seat's player, or null for a seat nobody has claimed yet. */
  names: Record<Seat, string | null>;
  /** Today's date in the team's time zone: the day the game room is for. */
  today: IsoDate;
  /** Whether today has a puzzle. */
  hasPuzzle: boolean;
  /** The open join link's code, while there is one. */
  invite: string | null;
  /** A four-letter code for the same link, and when it stops working (ms since 1970). */
  shortCode: { code: string; expiresAt: number } | null;
  /**
   * Set on a practice game: a one-off game outside the daily, on a puzzle the
   * schedule never uses, kept out of stats and the share card. `today` is then
   * the day it started, which it keeps.
   */
  practice?: true;
  /** The first hint, sent with the invite, while it waits for the partner to join. */
  hint?: { word: string; colors: TileColor[] };
  /** This player has chosen between a hint and a guess before, on any phone, so turns need no explaining. */
  knowsTurns?: true;
  /** Whether a game is waiting on this player, where the phone has more than one partner to look out for. */
  waiting?: boolean;
  /** The partner joined the day after that hint: `today` is its day until the game is finished. */
  late?: true;
  /** Games besides the day's. */
  extra?: {
    /** The number of the one being played, counting from 1, or null. */
    open: number | null;
    /** Set when that one was opened today, or is waiting in an invite, so it comes before the day's. */
    today?: true;
    /** How many more this pair can start. */
    left: number;
  };
}

/** One of a pair's finished games, as one of them may see it: all of it, now that it's over. */
export interface PastGame {
  /** Tells it from the pair's other games: its date, or `extra-3`. */
  id: string;
  /** The day it was for, or for an extra game, the day it started. */
  date: IsoDate;
  /** Set on an extra game: which one, counting from 1. */
  extra?: number;
  /** Set when that's the game an invite opened with, which counts like a day's. */
  invite?: true;
  view: PlayerView;
}

/** What `/api/team/games` answers: some of a pair's finished games, newest first. */
export interface PastGames {
  games: PastGame[];
  /** Ask for the games after this one next, or null if these are the last. */
  more: string | null;
}

/** The same as it's sent: a game the phone said it has comes without its view. */
export interface SentGames extends Omit<PastGames, 'games'> {
  games: (Omit<PastGame, 'view'> & { view?: PlayerView })[];
}

export type RefusalReason =
  | MoveError
  /** The move was for a turn that has already been played. */
  | 'stale'
  /** A reveal ask that's already been made, or a keep-playing with none to answer. */
  | 'already-asked'
  | RoomRefusal;

export type ServerMessage =
  /** The whole game as this phone may see it. Sent on connect and after every change. */
  | {
      type: 'view';
      date: IsoDate;
      /** Set in an extra game: which one, counting from 1. `date` is then the day it started. */
      extra?: number;
      /** Set when that's the game an invite opened with, which counts toward stats like a day's. */
      invite?: true;
      view: PlayerView;
      team: TeamView;
      /** The seat asking to reveal the words, waiting on the other to agree. */
      revealAsk: Seat | null;
      /** Whoever's turn it is wasn't looking, and has been sent a notification. */
      notified: boolean;
    }
  /** The partner put a letter down, or took one back. */
  | Spelling
  /** The partner knocked. */
  | Knock
  /** A move that wasn't played, and why. It cost nothing. */
  | { type: 'refused'; reason: RefusalReason; detail?: string }
  /** The two of you were partners already, so this game is now extra game `extra` on that team. */
  | { type: 'game-moved'; team: string; extra: number }
  | SeatMovedMessage;

/** The longest client message worth reading. A move is well under this. */
export const MAX_MESSAGE_BYTES = 512;

const MAX_LETTERS = 15;
const WORD = /^[a-z]{1,15}$/i;

/** Reads a message from a phone, or null if it isn't one. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  if (data.type === 'reveal') return { type: 'reveal' };
  if (data.type === 'keep-playing') return { type: 'keep-playing' };
  if (data.type === 'looking' && typeof data.here === 'boolean') {
    return { type: 'looking', here: data.here };
  }
  if (data.type === 'knock') {
    const { x, y } = data;
    return isPercent(x) && isPercent(y) ? { type: 'knock', x, y } : null;
  }
  if (data.type !== 'move' && data.type !== 'spelling') return null;

  const { turn, move } = data;
  if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < 1) return null;
  if (data.type === 'spelling') {
    const { kind, count } = data;
    if (kind !== 'hint' && kind !== 'guess') return null;
    if (typeof count !== 'number' || !Number.isInteger(count)) return null;
    if (count < 0 || count > MAX_LETTERS) return null;
    return { type: 'spelling', turn, kind, count };
  }
  if (!isRecord(move)) return null;
  if (move.kind === 'pass') return { type: 'move', turn, move: { kind: 'pass' } };
  if ((move.kind === 'hint' || move.kind === 'guess') && typeof move.word === 'string') {
    if (!WORD.test(move.word)) return null;
    return { type: 'move', turn, move: { kind: move.kind, word: move.word.toLowerCase() } };
  }
  return null;
}

function isPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
