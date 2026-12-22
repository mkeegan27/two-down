/**
 * What a live game room says about the pair in it, whichever game they're
 * playing. A game adds its own messages to these.
 */

import type { Seat } from './seat.ts';

/** Who's on the team and who has the game open right now. */
export interface TeamView {
  names: Record<Seat, string | null>;
  /** Whether each has the game in front of them now, not just connected. */
  online: Record<Seat, boolean>;
}

/** From a phone: whether the game is on screen, or behind a lock screen or another app. */
export interface LookingMessage {
  type: 'looking';
  here: boolean;
}

/** Why the room itself turned a message away, before the game's rules saw it. */
export type RoomRefusal =
  /** The partner hasn't joined the team yet. */
  | 'waiting-for-partner'
  /** Too many messages from one address in a minute. */
  | 'too-fast'
  /** The message couldn't be read. */
  | 'bad-message';

/**
 * The seat has moved to another phone, and the socket is about to close. A
 * message rather than a close code, because WebKit didn't report the close in our tests.
 */
export interface SeatMovedMessage {
  type: 'seat-moved';
}

/** From the room itself, rather than the game in it. */
export type RoomMessage = { type: 'refused'; reason: RoomRefusal } | SeatMovedMessage;
