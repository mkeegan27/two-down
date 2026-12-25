/**
 * A day's game for one team: whose turn it is, what each move does, and when
 * it ends. The server runs this to referee; the web app runs it to preview.
 *
 * Each player solves one secret word, and their partner holds its letters plus
 * four decoys. Seat 1 solves `puzzle.words[0]`, which seat 2 holds, and seat 2
 * solves `puzzle.words[1]`, which seat 1 holds.
 *
 * On a turn a player does exactly one thing:
 * - **hint**: spell a real word from their tiles. It shows as a row colored
 *   against the partner's word, like a Wordle row. Tiles are never used up:
 *   every turn starts with the full hand.
 * - **guess** their own word. A miss just spends the turn, with no feedback.
 *   Their partner sees each miss, so the partner's word is refused as a guess.
 * - **pass**, only once one of the two has solved, since hints then help no
 *   one (or the solver may want to wait).
 *
 * Each hint and guess counts as one turn. A pass is free: it hands the move
 * over without using one up. The team wins when both words are solved and loses
 * when the turn cap runs out first.
 *
 * State is plain JSON so the server can store it as is. Moves never mutate it.
 */

import { partnerOf } from '@two-down/pair';
import type { TileColor } from './color.ts';
import { colorWord } from './color.ts';
import type { Seat } from './index.ts';
import { MAX_TURNS, MIN_HINT_LENGTH } from './index.ts';

export interface PuzzleWord {
  /** The secret, lowercase. */
  word: string;
  /** The decoy letters dealt with it, lowercase. */
  decoys: string;
}

/** One day's puzzle, as the puzzle list stores it. */
export interface Puzzle {
  words: readonly [PuzzleWord, PuzzleWord];
}

export type Turn =
  | {
      kind: 'hint';
      seat: Seat;
      word: string;
      /** One per letter of `word`, against the partner's secret. */
      colors: TileColor[];
    }
  | { kind: 'guess'; seat: Seat; guess: string; correct: boolean }
  | { kind: 'pass'; seat: Seat };

export interface GameState {
  puzzle: Puzzle;
  /** Who moved first. Turns alternate from there. */
  firstSeat: Seat;
  /** Turns allowed before the game is lost, or null to play on past the cap. */
  maxTurns: number | null;
  /** The tiles each seat holds, alphabetical so they give nothing away. Never used up. */
  hands: Record<Seat, string[]>;
  solved: Record<Seat, boolean>;
  /** Every move in order, passes included. For the turns used up, see `turnsTaken`. */
  turns: Turn[];
}

export type Move =
  { kind: 'hint'; word: string } | { kind: 'guess'; word: string } | { kind: 'pass' };

/** What the engine needs to know about words. Kept outside the state so it stays small. */
export interface Lexicon {
  isWord(word: string): boolean;
}

export type MoveError =
  | 'game-over'
  | 'not-your-turn'
  /** The hint is shorter than `MIN_HINT_LENGTH`. */
  | 'too-short'
  /** The hint needs a letter, or more copies of one, than this player holds. */
  | 'not-in-hand'
  /** The hint or guess isn't in the dictionary. */
  | 'not-a-word'
  /** The hint contains the partner's secret, which would give it away. */
  | 'gives-away-secret'
  /** This player already played that hint. */
  | 'already-played'
  /** The partner has solved, so hints no longer help. */
  | 'partner-solved'
  /** This player has already solved. */
  | 'already-solved'
  /** The guess isn't the length of the secret. */
  | 'wrong-length'
  /** The guess was already tried and missed. */
  | 'already-guessed'
  /** The guess is the partner's secret, and a miss would show it to them. */
  | 'partners-word'
  /** Passing is only allowed once someone has solved. */
  | 'cannot-pass';

export type MoveResult =
  { ok: true; state: GameState; turn: Turn } | { ok: false; error: MoveError; detail?: string };

export type GameStatus = 'playing' | 'won' | 'lost';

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
    hands: { 1: dealHand(normalized, 1), 2: dealHand(normalized, 2) },
    solved: { 1: false, 2: false },
    turns: [],
  };
}

/** The parts of a game that say whose move it is and how it stands, shared by a player's view. */
export type Progress = Pick<GameState, 'firstSeat' | 'maxTurns' | 'solved' | 'turns'>;

/** Whose move it is. Moves alternate even after one player has solved, and a pass is a move. */
export function currentSeat(state: Pick<Progress, 'firstSeat' | 'turns'>): Seat {
  return state.turns.length % 2 === 0 ? state.firstSeat : partnerOf(state.firstSeat);
}

/** Whether a move uses up a turn. Hints and guesses do; a pass is free. */
export const countsAsTurn = (turn: Turn): boolean => turn.kind !== 'pass';

/** How many turns the pair has used: the score, once they've won. */
export function turnsTaken(turns: readonly Turn[]): number {
  return turns.filter(countsAsTurn).length;
}

/**
 * The place in the game of the move about to be made, from 1. It counts passes,
 * so a phone's move can be matched to the game it was made on.
 */
export function moveNumber(state: Pick<Progress, 'turns'>): number {
  return state.turns.length + 1;
}

export function gameStatus(state: Progress): GameStatus {
  if (state.solved[1] && state.solved[2]) return 'won';
  if (state.maxTurns !== null && turnsTaken(state.turns) >= state.maxTurns) return 'lost';
  return 'playing';
}

/** Whether `seat` may pass right now (ignoring whose turn it is). */
export function canPass(state: Pick<Progress, 'solved'>, seat: Seat): boolean {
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

  const word = move.word.trim().toLowerCase();
  if (!/^[a-z]*$/.test(word)) return { ok: false, error: 'not-a-word', detail: word };
  if (word.length < MIN_HINT_LENGTH) return { ok: false, error: 'too-short' };

  const hand = [...state.hands[seat]];
  for (const letter of word) {
    const i = hand.indexOf(letter);
    if (i < 0) return { ok: false, error: 'not-in-hand', detail: letter };
    hand.splice(i, 1);
  }

  if (!lexicon.isWord(word)) return { ok: false, error: 'not-a-word', detail: word };

  const secret = secretFor(state.puzzle, partner).word;
  if (word.includes(secret)) return { ok: false, error: 'gives-away-secret', detail: word };

  const played = state.turns.some((t) => t.kind === 'hint' && t.seat === seat && t.word === word);
  if (played) return { ok: false, error: 'already-played', detail: word };

  return commit(state, { kind: 'hint', seat, word, colors: colorWord(word, secret) });
}

function guess(state: GameState, seat: Seat, raw: string, lexicon: Lexicon): MoveResult {
  if (state.solved[seat]) return { ok: false, error: 'already-solved' };

  const word = raw.trim().toLowerCase();
  const secret = secretFor(state.puzzle, seat).word;
  if (word.length !== secret.length) return { ok: false, error: 'wrong-length' };
  if (word !== secret && (!/^[a-z]+$/.test(word) || !lexicon.isWord(word))) {
    return { ok: false, error: 'not-a-word', detail: word };
  }
  if (word !== secret && word === secretFor(state.puzzle, partnerOf(seat)).word) {
    return { ok: false, error: 'partners-word' };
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
