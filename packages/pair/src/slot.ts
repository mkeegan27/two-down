/**
 * The slot a new game for two plugs into. A game gives its rules as plain
 * functions (`PairGame`), and the slot does the rest: deals it, checks whose
 * move it is, and sends each player only their own view.
 *
 * Nothing here knows where it runs. The server's room and the page that plays
 * both sides on one screen use the same functions, so a game behaves the same
 * in each.
 */

import type { RoomRefusal, TeamView } from './room.ts';
import type { Seat } from './seat.ts';

/** What a game is dealt from. The same deal always gives the same game. */
export interface Deal {
  /** Different for every pair, and for each of their games. */
  seed: string;
  /** Which of the pair's games this is, from 1, for going through a list without repeats. */
  n: number;
}

/** Tells real words from made-up ones. */
export interface Words {
  isWord(word: string): boolean;
}

/** Who may move now: one player, whoever likes, or nobody because it has ended. */
export type Next = Seat | 'either' | 'over';

/** The game after a move, or why it can't be played, as a sentence for the player who tried. */
export type Played<State> = { state: State } | { refused: string };

/**
 * A game's rules. They must be pure: no clock, no chance beyond `seed`, and
 * nothing changed in place. `State`, `Move` and `View` are sent and stored as JSON.
 */
export interface PairGame<State = unknown, Move = unknown, View = unknown> {
  /** Raise it when a change to the rules would break a saved game. Those start over. */
  version: number;
  begin(deal: Deal): State;
  /** Reads a move sent by a phone, or null if it isn't one. Trust nothing about `raw`. */
  read(raw: unknown): Move | null;
  /** The words `play` will look up for this move, if it checks any. */
  words?(move: Move): string[];
  /** Plays a move by a player whose move it is. */
  play(state: State, seat: Seat, move: Move, words: Words): Played<State>;
  /** What `seat` may see. Anything they shouldn't know must be left out: it's all sent to their phone. */
  view(state: State, seat: Seat): View;
  next(state: State): Next;
}

/** A game in the slot, as it's stored. */
export interface SlotGame {
  /** Which game it is. */
  name: string;
  n: number;
  /** The rules' version it was dealt under. */
  version: number;
  state: unknown;
}

/** What a phone sends. `n` is the game it has on screen, so nothing lands in the one after. */
export type SlotMessage =
  | { type: 'move'; n: number; move: unknown }
  /** Deals a new game in place of this one. */
  | { type: 'again'; n: number };

export interface SlotView<View = unknown> {
  type: 'view';
  /** Whose view it is. */
  seat: Seat;
  n: number;
  version: number;
  view: View;
  next: Next;
  team: TeamView;
}

/** A move that wasn't played. `text` is there when it was the game's own rules that said no. */
export interface SlotRefusal {
  type: 'refused';
  reason: RoomRefusal | 'not-your-move' | 'old-game' | 'rules';
  text?: string;
}

/** The longest message worth reading. */
export const MAX_SLOT_MESSAGE = 2048;

/** Reads a message from a phone, or null if it isn't one. The move inside is the game's to read. */
export function readSlotMessage(raw: unknown): SlotMessage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { type, n, move } = raw as Record<string, unknown>;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return null;
  if (type === 'again') return { type, n };
  return type === 'move' && move !== undefined ? { type, n, move } : null;
}

/** Deals the pair's game `n`. `pair` is whatever tells them from any other pair. */
export function deal(name: string, rules: PairGame, pair: string, n: number): SlotGame {
  const state = rules.begin({ seed: `${pair}:${name}:${n}`, n });
  return { name, n, version: rules.version, state };
}

/** The same game, or a new one if its rules have changed since it was dealt. */
export function upToDate(game: SlotGame, rules: PairGame, pair: string): SlotGame {
  return game.version === rules.version ? game : deal(game.name, rules, pair, game.n + 1);
}

/** Acts on a message from `seat`: the game as it then stands, or why nothing changed. */
export function takeMessage(
  game: SlotGame,
  rules: PairGame,
  pair: string,
  seat: Seat,
  message: SlotMessage,
  words: Words,
): SlotGame | SlotRefusal {
  if (message.n !== game.n) return { type: 'refused', reason: 'old-game' };
  if (message.type === 'again') return deal(game.name, rules, pair, game.n + 1);
  const move = rules.read(message.move);
  if (move === null) return { type: 'refused', reason: 'bad-message' };
  const next = rules.next(game.state);
  if (next !== 'either' && next !== seat) return { type: 'refused', reason: 'not-your-move' };
  const played = rules.play(game.state, seat, move, words);
  if ('refused' in played) return { type: 'refused', reason: 'rules', text: played.refused };
  return { ...game, state: played.state };
}

/** What `seat`'s phone is sent. */
export function slotView(game: SlotGame, rules: PairGame, seat: Seat, team: TeamView): SlotView {
  const { n, version, state } = game;
  return {
    type: 'view',
    seat,
    n,
    version,
    view: rules.view(state, seat),
    next: rules.next(state),
    team,
  };
}

/**
 * Chance that comes out the same for the same seed: numbers from 0 up to 1,
 * like `Math.random`. For dealing a game.
 */
export function chance(seed: string): () => number {
  let s = 0x811c9dc5;
  for (const c of seed) s = Math.imul(s ^ (c.codePointAt(0) ?? 0), 0x01000193);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
