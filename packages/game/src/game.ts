/**
 * A day's game for one team: whose turn it is, what each move does, and when
 * it ends. The server runs this to referee; the web app runs it to preview.
 *
 * Each player solves one secret word, and their partner holds its letters plus
 * four decoys. Seat 1 solves `puzzle.words[0]`, which seat 2 holds, and seat 2
 * solves `puzzle.words[1]`, which seat 1 holds.
 *
 * On a turn a player does exactly one thing:
 * - **hint**: play a word onto the board using tiles from their hand. The new
 *   tiles are colored against the partner's word.
 * - **guess** their own word. A miss just spends the turn, with no feedback.
 * - **pass**, only once one of the two has solved, since hints then help no
 *   one (or the solver may have nothing left to play).
 *
 * Every move counts as one turn. The team wins when both words are solved and
 * loses when the turn cap runs out first.
 *
 * State is plain JSON so the server can store it as is. Moves never mutate it.
 */

import type { Board, Cell, Direction, FormedWord, PlacementError, TileDrop } from './board.ts';
import { cellOf, emptyBoard, readPlacement } from './board.ts';
import type { TileColor } from './color.ts';
import { colorPlay } from './color.ts';
import type { Seat } from './index.ts';
import { MAX_TURNS } from './index.ts';

export interface PuzzleWord {
  /** The secret, lowercase. */
  word: string;
  /** The decoy letters dealt with it, lowercase. */
  decoys: string;
}

/** One day's puzzle, as `data/schedule.json` stores it. */
export interface Puzzle {
  words: readonly [PuzzleWord, PuzzleWord];
}

export interface PlacedTile {
  row: number;
  col: number;
  letter: string;
  color: TileColor;
}

export type Turn =
  | {
      kind: 'hint';
      seat: Seat;
      /** The word along the hint's direction; its new tiles are the colored ones. */
      word: string;
      /** Where that word starts, which may be a tile already on the board. */
      start: Cell;
      direction: Direction;
      /** The new tiles, in reading order. */
      tiles: PlacedTile[];
      /** Other words the new tiles made crosswise. */
      crossWords: string[];
    }
  | { kind: 'guess'; seat: Seat; guess: string; correct: boolean }
  | { kind: 'pass'; seat: Seat };

export interface GameState {
  puzzle: Puzzle;
  /** Who moved first. Turns alternate from there. */
  firstSeat: Seat;
  /** Turns allowed before the game is lost, or null to play on (for playtesting). */
  maxTurns: number | null;
  board: Board;
  /** The tiles each seat has left to play, alphabetical so they give nothing away. */
  hands: Record<Seat, string[]>;
  solved: Record<Seat, boolean>;
  turns: Turn[];
}

export type Move =
  | { kind: 'hint'; direction: Direction; tiles: TileDrop[] }
  | { kind: 'guess'; word: string }
  | { kind: 'pass' };

/** What the engine needs to know about words. Kept outside the state so it stays small. */
export interface Lexicon {
  isWord(word: string): boolean;
}

export type MoveError =
  | PlacementError
  | 'game-over'
  | 'not-your-turn'
  /** The tiles aren't all in this player's hand. */
  | 'not-in-hand'
  /** A word the hint makes isn't in the dictionary. */
  | 'not-a-word'
  /** A word the hint makes contains the partner's secret, which would give it away. */
  | 'gives-away-secret'
  /** The partner has solved, so hints no longer help. */
  | 'partner-solved'
  /** This player has already solved. */
  | 'already-solved'
  /** The guess isn't the length of the secret. */
  | 'wrong-length'
  /** The guess was already tried and missed. */
  | 'already-guessed'
  /** Passing is only allowed once someone has solved. */
  | 'cannot-pass';

export type MoveResult =
  { ok: true; state: GameState; turn: Turn } | { ok: false; error: MoveError; detail?: string };

export type GameStatus = 'playing' | 'won' | 'lost';

export function partnerOf(seat: Seat): Seat {
  return seat === 1 ? 2 : 1;
}

/** The word `seat` is solving. */
export function secretFor(puzzle: Puzzle, seat: Seat): PuzzleWord {
  return seat === 1 ? puzzle.words[0] : puzzle.words[1];
}

/** The letters `seat` is dealt: the partner's secret plus its decoys. */
export function dealHand(puzzle: Puzzle, seat: Seat): string[] {
  const { word, decoys } = secretFor(puzzle, partnerOf(seat));
  return Array.from((word + decoys).toLowerCase()).sort();
}

export function newGame(
  puzzle: Puzzle,
  options: { firstSeat?: Seat; maxTurns?: number | null } = {},
): GameState {
  const words = puzzle.words.map((w) => ({
    word: w.word.toLowerCase(),
    decoys: w.decoys.toLowerCase(),
  })) as [PuzzleWord, PuzzleWord];
  const normalized: Puzzle = { words };
  return {
    puzzle: normalized,
    firstSeat: options.firstSeat ?? 1,
    maxTurns: options.maxTurns === undefined ? MAX_TURNS : options.maxTurns,
    board: emptyBoard(),
    hands: { 1: dealHand(normalized, 1), 2: dealHand(normalized, 2) },
    solved: { 1: false, 2: false },
    turns: [],
  };
}

/** Whose move it is. Turns alternate even after one player has solved. */
export function currentSeat(state: GameState): Seat {
  return state.turns.length % 2 === 0 ? state.firstSeat : partnerOf(state.firstSeat);
}

/** The number of the turn about to be played, from 1. */
export function turnNumber(state: GameState): number {
  return state.turns.length + 1;
}

export function gameStatus(state: GameState): GameStatus {
  if (state.solved[1] && state.solved[2]) return 'won';
  if (state.maxTurns !== null && state.turns.length >= state.maxTurns) return 'lost';
  return 'playing';
}

/** Whether `seat` may pass right now (ignoring whose turn it is). */
export function canPass(state: GameState, seat: Seat): boolean {
  return state.solved[seat] || state.solved[partnerOf(seat)];
}

/**
 * Plays `move` for `seat`. Returns the next state and the turn as recorded,
 * or why the move isn't allowed. An illegal move costs nothing.
 */
export function applyMove(state: GameState, seat: Seat, move: Move, lexicon: Lexicon): MoveResult {
  if (gameStatus(state) !== 'playing') return { ok: false, error: 'game-over' };
  if (seat !== currentSeat(state)) return { ok: false, error: 'not-your-turn' };

  switch (move.kind) {
    case 'hint':
      return hint(state, seat, move, lexicon);
    case 'guess':
      return guess(state, seat, move.word, lexicon);
    case 'pass':
      if (!canPass(state, seat)) return { ok: false, error: 'cannot-pass' };
      return commit(state, { kind: 'pass', seat });
  }
}

function hint(
  state: GameState,
  seat: Seat,
  move: Extract<Move, { kind: 'hint' }>,
  lexicon: Lexicon,
): MoveResult {
  const partner = partnerOf(seat);
  if (state.solved[partner]) return { ok: false, error: 'partner-solved' };

  const read = readPlacement(state.board, move.tiles, move.direction);
  if (!read.ok) return read;
  const { main, cross } = read.placement;

  const hand = [...state.hands[seat]];
  for (const tile of move.tiles) {
    const i = hand.indexOf(tile.letter.toLowerCase());
    if (i < 0) return { ok: false, error: 'not-in-hand', detail: tile.letter.toLowerCase() };
    hand.splice(i, 1);
  }

  const words: FormedWord[] = [main, ...cross];
  const unknown = words.find((w) => !lexicon.isWord(w.word));
  if (unknown) return { ok: false, error: 'not-a-word', detail: unknown.word };

  const secret = secretFor(state.puzzle, partner).word;
  const giveaway = words.find((w) => w.word.includes(secret));
  if (giveaway) return { ok: false, error: 'gives-away-secret', detail: giveaway.word };

  const colors = colorPlay(main.word, main.placed, secret);
  const number = turnNumber(state);
  const tiles: PlacedTile[] = main.placed.map((index, n) => ({
    ...cellOf(main, index),
    letter: main.word[index] ?? '',
    color: colors[n] ?? 'grey',
  }));

  const board = state.board.map((row) => [...row]);
  for (const { row, col, letter, color } of tiles) {
    const line = board[row];
    if (line) line[col] = { letter, seat, color, turn: number };
  }

  return commit(
    { ...state, board, hands: { ...state.hands, [seat]: hand } },
    {
      kind: 'hint',
      seat,
      word: main.word,
      start: main.start,
      direction: main.direction,
      tiles,
      crossWords: cross.map((w) => w.word),
    },
  );
}

function guess(state: GameState, seat: Seat, raw: string, lexicon: Lexicon): MoveResult {
  if (state.solved[seat]) return { ok: false, error: 'already-solved' };

  const word = raw.trim().toLowerCase();
  const secret = secretFor(state.puzzle, seat).word;
  if (word.length !== secret.length) return { ok: false, error: 'wrong-length' };
  if (word !== secret && (!/^[a-z]+$/.test(word) || !lexicon.isWord(word))) {
    return { ok: false, error: 'not-a-word', detail: word };
  }
  const tried = state.turns.some((t) => t.kind === 'guess' && t.seat === seat && t.guess === word);
  if (tried) return { ok: false, error: 'already-guessed', detail: word };

  const correct = word === secret;
  const next = correct ? { ...state, solved: { ...state.solved, [seat]: true } } : state;
  return commit(next, { kind: 'guess', seat, guess: word, correct });
}

function commit(state: GameState, turn: Turn): MoveResult {
  return { ok: true, state: { ...state, turns: [...state.turns, turn] }, turn };
}
