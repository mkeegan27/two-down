/**
 * The shared board and how a hint lands on it, Scrabble-style: tiles go in one
 * line, across or down, with no gaps except tiles already there. After the
 * first word, every word must cross or touch what's on the board.
 *
 * This file only reads the board. It knows nothing about hands, turns or
 * secrets, so the web app can check a placement before it's sent.
 */

import type { TileColor } from './color.ts';
import type { Seat } from './index.ts';
import { GRID_SIZE } from './index.ts';

export type Direction = 'across' | 'down';

export interface Cell {
  row: number;
  col: number;
}

/** A tile the player wants to put down. Letters are a to z, either case. */
export interface TileDrop extends Cell {
  letter: string;
}

export interface Tile {
  letter: string;
  /** Who placed it. Its color is against that player's partner's word. */
  seat: Seat;
  color: TileColor;
  /** The turn it was placed on, from 1. */
  turn: number;
}

/** `board[row][col]`, `GRID_SIZE` square. */
export type Board = (Tile | null)[][];

/** A word the placement spells, read along one line. */
export interface FormedWord {
  word: string;
  start: Cell;
  direction: Direction;
  /** Indexes into `word` of the tiles this placement adds. */
  placed: number[];
}

export interface Placement {
  /** The word along the chosen direction. Its tiles are the ones that get colored. */
  main: FormedWord;
  /** Words the new tiles make crosswise, one per new tile that touches another tile. */
  cross: FormedWord[];
}

export type PlacementError =
  | 'no-tiles'
  | 'bad-letter'
  | 'off-board'
  | 'occupied'
  | 'same-cell'
  | 'not-in-line'
  | 'gap'
  | 'too-short'
  | 'not-connected';

export type PlacementResult =
  { ok: true; placement: Placement } | { ok: false; error: PlacementError };

export function emptyBoard(): Board {
  return Array.from({ length: GRID_SIZE }, () => Array<Tile | null>(GRID_SIZE).fill(null));
}

export function tileAt(board: Board, row: number, col: number): Tile | null {
  return board[row]?.[col] ?? null;
}

function onBoard({ row, col }: Cell): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    col >= 0 &&
    row < GRID_SIZE &&
    col < GRID_SIZE
  );
}

const STEP: Record<Direction, Cell> = { across: { row: 0, col: 1 }, down: { row: 1, col: 0 } };

/**
 * Reads the run of tiles through `from` along `direction`, counting both the
 * board and the tiles being dropped. Returns the whole run, however short.
 */
function readRun(
  board: Board,
  drops: ReadonlyMap<string, string>,
  from: Cell,
  direction: Direction,
): FormedWord {
  const step = STEP[direction];
  const letterAt = (row: number, col: number): string | undefined =>
    drops.get(key(row, col)) ?? tileAt(board, row, col)?.letter;

  let { row, col } = from;
  while (letterAt(row - step.row, col - step.col) !== undefined) {
    row -= step.row;
    col -= step.col;
  }
  const start = { row, col };

  let word = '';
  const placed: number[] = [];
  for (let letter = letterAt(row, col); letter !== undefined; letter = letterAt(row, col)) {
    if (drops.has(key(row, col))) placed.push(word.length);
    word += letter;
    row += step.row;
    col += step.col;
  }
  return { word, start, direction, placed };
}

function key(row: number, col: number): string {
  return `${row},${col}`;
}

/**
 * Checks where a hint's tiles go and reads the words they make. Spelling and
 * hands are checked elsewhere; this is geometry only.
 *
 * `direction` says which way the hint reads. It matters when a single tile is
 * dropped, and must match the line when there are more.
 */
export function readPlacement(
  board: Board,
  tiles: readonly TileDrop[],
  direction: Direction,
): PlacementResult {
  const [first] = tiles;
  if (!first) return { ok: false, error: 'no-tiles' };

  const drops = new Map<string, string>();
  for (const tile of tiles) {
    if (!/^[a-z]$/i.test(tile.letter)) return { ok: false, error: 'bad-letter' };
    if (!onBoard(tile)) return { ok: false, error: 'off-board' };
    if (tileAt(board, tile.row, tile.col)) return { ok: false, error: 'occupied' };
    const k = key(tile.row, tile.col);
    if (drops.has(k)) return { ok: false, error: 'same-cell' };
    drops.set(k, tile.letter.toLowerCase());
  }

  const across = direction === 'across';
  const inLine = tiles.every((t) => (across ? t.row === first.row : t.col === first.col));
  if (!inLine) return { ok: false, error: 'not-in-line' };

  const main = readRun(board, drops, first, direction);
  if (main.placed.length !== tiles.length) return { ok: false, error: 'gap' };
  if (main.word.length < 2) return { ok: false, error: 'too-short' };

  const crossDirection: Direction = across ? 'down' : 'across';
  const cross = tiles
    .map((tile) => readRun(board, drops, tile, crossDirection))
    .filter((run) => run.word.length > 1);

  const boardIsEmpty = board.every((row) => row.every((cell) => cell === null));
  const touches = main.placed.length < main.word.length || cross.length > 0;
  if (!boardIsEmpty && !touches) return { ok: false, error: 'not-connected' };

  return { ok: true, placement: { main, cross } };
}

/** The cell of letter `index` of a formed word. */
export function cellOf(word: FormedWord, index: number): Cell {
  const step = STEP[word.direction];
  return { row: word.start.row + step.row * index, col: word.start.col + step.col * index };
}
