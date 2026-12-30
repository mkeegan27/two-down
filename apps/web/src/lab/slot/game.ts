import type { Next, PairGame, Seat } from '@two-down/pair';
import type { ComponentType } from 'preact';

/** What a game's screen is given. It's drawn again each time any of it changes. */
export interface ScreenProps<View = unknown, Move = unknown> {
  /** What this player may see, from the game's own `view`. */
  view: View;
  seat: Seat;
  /** The partner's name. */
  partner: string;
  next: Next;
  /** Whether this player may move now. */
  canMove: boolean;
  /** Plays a move. The answer comes back as a new `view`, or as a line about why not. */
  play: (move: Move) => void;
}

/** A game in the lab. Its slug is its address, and what its rules are found by on the server. */
export interface LabGame<State = unknown, Move = unknown, View = unknown> {
  slug: string;
  name: string;
  about: string;
  rules: PairGame<State, Move, View>;
  Screen: ComponentType<ScreenProps<View, Move>>;
}

/**
 * Checks that a game's screen draws what its rules show and plays moves they
 * take. After that, the slot has no need to know what either is.
 */
export const labGame = <State, Move, View>(game: LabGame<State, Move, View>) =>
  game as unknown as LabGame;
