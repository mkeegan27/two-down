/**
 * What one player may see of a game. The turn screen draws only this, on one
 * phone and on two, and on two phones it's all the server ever sends.
 *
 * The rule it keeps: a player never gets their own secret word, or anything
 * that spells it (the partner's hand is its letters plus decoys), until they
 * have solved it or the game is over.
 */

import { partnerOf } from '@two-down/pair';
import { gameStatus, secretFor, type GameState, type GameStatus, type Progress } from './game.ts';
import type { Seat } from './index.ts';

export interface PlayerView extends Progress {
  /** Whose view this is. */
  seat: Seat;
  /** How long each seat's word is. */
  lengths: Record<Seat, number>;
  /**
   * Each seat's word, where this player may know it: always the partner's
   * (it's the one they clue), and their own only once it's solved or the game
   * is over.
   */
  words: Record<Seat, string | null>;
  /** This player's tiles: the partner's word plus its decoys, alphabetical. */
  hand: string[];
  status: GameStatus;
  /** Set when the players gave up and revealed the words. */
  gaveUp: boolean;
}

/** `seat`'s view of `state`. */
export function viewFor(state: GameState, seat: Seat, gaveUp = false): PlayerView {
  const status = gameStatus(state);
  const over = status !== 'playing' || gaveUp;
  const word = (s: Seat) => secretFor(state.puzzle, s).word;
  const partner = partnerOf(seat);
  return {
    seat,
    firstSeat: state.firstSeat,
    maxTurns: state.maxTurns,
    solved: { ...state.solved },
    turns: state.turns,
    lengths: { 1: word(1).length, 2: word(2).length },
    words: {
      [seat]: over || state.solved[seat] ? word(seat) : null,
      [partner]: word(partner),
    } as Record<Seat, string | null>,
    hand: [...state.hands[seat]],
    status,
    gaveUp,
  };
}
