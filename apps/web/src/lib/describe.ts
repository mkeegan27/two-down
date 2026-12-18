/**
 * Everything the game says in words: tile states, squares, moves and errors.
 * Screen readers hear these, and the visible text uses the same phrases, so
 * the game reads the same whichever way you take it in.
 */

import { MAX_TURNS } from '@two-down/game';
import type { Cell, Direction, MoveError, Seat, TileColor, Turn } from '@two-down/game';

export type Names = Readonly<Record<Seat, string>>;

export const COLOR_NAME: Record<TileColor, string> = {
  green: 'right spot',
  yellow: 'in the word',
  grey: 'not in the word',
};

export const upper = (word: string) => word.toUpperCase();

/** "Turn 3 of 9", or past the cap while playtesting: "Turn 11, past 9". */
export function turnLabel(n: number): string {
  return n <= MAX_TURNS ? `Turn ${n} of ${MAX_TURNS}` : `Turn ${n}, past ${MAX_TURNS}`;
}

/** "row 5, column 3", counting from 1. */
export function where({ row, col }: Cell): string {
  return `row ${row + 1}, column ${col + 1}`;
}

/** "1 right spot, 2 in the word, 1 not in the word", leaving out zeros. */
export function tally(colors: readonly TileColor[]): string {
  const order: TileColor[] = ['green', 'yellow', 'grey'];
  return order
    .map((c) => [c, colors.filter((x) => x === c).length] as const)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => `${n} ${COLOR_NAME[c]}`)
    .join(', ');
}

/**
 * One turn, as the next player hears it. For example: "Sam played STOVE,
 * down from row 1, column 6. S in the word, T in the word, O not in the word,
 * V right spot."
 */
export function describeTurn(turn: Turn, names: Names): string {
  const who = names[turn.seat];
  switch (turn.kind) {
    case 'hint': {
      const tiles = turn.tiles.map((t) => `${upper(t.letter)} ${COLOR_NAME[t.color]}`).join(', ');
      return `${who} played ${upper(turn.word)}, ${turn.direction} from ${where(turn.start)}. ${capitalize(tiles)}.`;
    }
    case 'guess':
      return turn.correct
        ? `${who} guessed ${upper(turn.guess)}. Solved!`
        : `${who} guessed ${upper(turn.guess)}. Not it.`;
    case 'pass':
      return `${who} passed.`;
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface SquareInfo {
  cell: Cell;
  /** A played tile: its letter, color and whether the viewer played it. */
  played?: { letter: string; color: TileColor; by: string } | undefined;
  /** A tile put down this turn but not played yet. */
  pending?: string | undefined;
}

/** A board square's accessible name, for example "Row 5, column 3, H, right spot, from Sam". */
export function describeSquare({ cell, played, pending }: SquareInfo): string {
  const place = capitalize(where(cell));
  if (played) {
    return `${place}, ${upper(played.letter)}, ${COLOR_NAME[played.color]}, from ${played.by}`;
  }
  if (pending) return `${place}, ${upper(pending)}, not played yet`;
  return `${place}, empty`;
}

export function describeDirection(direction: Direction): string {
  return direction === 'across' ? 'Typing across' : 'Typing down';
}

/** A plain sentence for a move the rules refused. */
export function describeError(
  error: MoveError | 'network',
  detail: string | undefined,
  context: { partner: string; length: number },
): string {
  const word = detail ? upper(detail) : 'That';
  switch (error) {
    case 'no-tiles':
      return 'Put down at least one tile first.';
    case 'occupied':
      return 'That square is already taken.';
    case 'same-cell':
    case 'not-in-line':
      return 'Tiles have to go in one line, across or down.';
    case 'gap':
      return 'Tiles have to make one word, with no gaps.';
    case 'too-short':
      return 'A word needs at least two letters.';
    case 'not-connected':
      return 'Your word has to cross or touch a tile on the board.';
    case 'not-in-hand':
      return `${word} isn’t in your tiles.`;
    case 'not-a-word':
      return `${word} isn’t in the word list.`;
    case 'gives-away-secret':
      return `${word} gives away ${context.partner}’s word. Try another.`;
    case 'partner-solved':
      return `${context.partner} has solved, so hints won’t help now. Guess or pass.`;
    case 'already-solved':
      return 'You’ve already solved your word.';
    case 'wrong-length':
      return `Your word has ${context.length} letters.`;
    case 'already-guessed':
      return `You already guessed ${word}.`;
    case 'cannot-pass':
      return 'You can pass once one of you has solved.';
    case 'not-your-turn':
      return 'It’s not your turn.';
    case 'game-over':
      return 'This game is over.';
    case 'bad-letter':
    case 'off-board':
      return 'That tile can’t go there.';
    case 'network':
      return 'Couldn’t reach the word list. Check your connection and try again.';
  }
}
