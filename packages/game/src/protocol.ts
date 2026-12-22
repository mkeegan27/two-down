/**
 * The messages two phones and the server's game room trade over a WebSocket.
 * Both sides import these types, and the server parses every incoming message
 * with `parseClientMessage` before acting on it.
 */

import type { IsoDate } from '@two-down/pair';
import type { TileColor } from './color.ts';
import type { Move, MoveError } from './game.ts';
import type { Seat } from './index.ts';
import type { PlayerView } from './view.ts';

export type ClientMessage =
  /**
   * Play a move. `turn` is the turn number the phone believes is current, so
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
  /** Whether the game is on screen, or behind a lock screen or another app. */
  | { type: 'looking'; here: boolean };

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
  /** The partner joined the day after that hint: `today` is its day until the game is finished. */
  late?: true;
  /** Extra games, once both have joined and where there are any. */
  extra?: {
    /** The number of the one being played, counting from 1, or null. */
    open: number | null;
    /** How many more this pair can start. */
    left: number;
  };
}

/** Who's on the team and who has the game open right now. */
export interface TeamView {
  names: Record<Seat, string | null>;
  /** Whether each has the game in front of them now, not just connected. */
  online: Record<Seat, boolean>;
}

export type RefusalReason =
  | MoveError
  /** The move was for a turn that has already been played. */
  | 'stale'
  /** A reveal ask that's already been made, or a keep-playing with none to answer. */
  | 'already-asked'
  /** The partner hasn't joined the team yet. */
  | 'waiting-for-partner'
  /** Too many messages from one address in a minute. */
  | 'too-fast'
  /** The message couldn't be read. */
  | 'bad-message';

export type ServerMessage =
  /** The whole game as this phone may see it. Sent on connect and after every change. */
  | {
      type: 'view';
      date: IsoDate;
      /** Set in an extra game: which one, counting from 1. `date` is then the day it started. */
      extra?: number;
      view: PlayerView;
      team: TeamView;
      /** The seat asking to reveal the words, waiting on the other to agree. */
      revealAsk: Seat | null;
      /** Whoever's turn it is wasn't looking, and has been sent a notification. */
      notified: boolean;
    }
  /** A move that wasn't played, and why. It cost nothing. */
  | { type: 'refused'; reason: RefusalReason; detail?: string }
  /**
   * The seat has moved to another phone, and the socket is about to close. A
   * message rather than a close code, because WebKit didn't report the close in our tests.
   */
  | { type: 'seat-moved' };

/** The longest client message worth reading. A move is well under this. */
export const MAX_MESSAGE_BYTES = 512;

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
  if (data.type !== 'move') return null;

  const { turn, move } = data;
  if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < 1) return null;
  if (!isRecord(move)) return null;
  if (move.kind === 'pass') return { type: 'move', turn, move: { kind: 'pass' } };
  if ((move.kind === 'hint' || move.kind === 'guess') && typeof move.word === 'string') {
    if (!WORD.test(move.word)) return null;
    return { type: 'move', turn, move: { kind: move.kind, word: move.word.toLowerCase() } };
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
