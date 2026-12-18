/**
 * Composing a hint: the tiles a player has put down but not yet played, and
 * the cursor they type at. It works like the NYT Crossword: the cursor moves
 * across or down, typing fills the square and steps on, and Backspace steps
 * back. Squares that already hold a played tile are skipped over.
 *
 * Pure functions over plain values, so the rules are easy to test; the store
 * keeps the state in signals.
 */

import {
  GRID_SIZE,
  tileAt,
  type Board,
  type Cell,
  type Direction,
  type TileDrop,
} from '@two-down/game';

/** A tile put down this turn, remembering which hand slot it came from. */
export interface DraftTile extends TileDrop {
  slot: number;
}

export interface Draft {
  pending: DraftTile[];
  cursor: Cell;
  direction: Direction;
}

export type DraftResult = { ok: true; draft: Draft } | { ok: false; error: DraftError };
export type DraftError = 'not-in-hand' | 'no-room';

export const CENTER: Cell = { row: (GRID_SIZE - 1) / 2, col: (GRID_SIZE - 1) / 2 };

export function emptyDraft(): Draft {
  return { pending: [], cursor: CENTER, direction: 'across' };
}

const STEP: Record<Direction, Cell> = { across: { row: 0, col: 1 }, down: { row: 1, col: 0 } };

export function sameCell(a: Cell, b: Cell): boolean {
  return a.row === b.row && a.col === b.col;
}

export function inBounds({ row, col }: Cell): boolean {
  return row >= 0 && col >= 0 && row < GRID_SIZE && col < GRID_SIZE;
}

export function pendingAt(pending: readonly DraftTile[], cell: Cell): DraftTile | undefined {
  return pending.find((t) => sameCell(t, cell));
}

/**
 * Which slots of the hand are out on the board. The hand stays in a fixed
 * order and a used slot shows as a gap, so tiles don't jump around.
 */
export function usedSlots(hand: readonly string[], pending: readonly DraftTile[]): boolean[] {
  const taken = new Set(pending.map((t) => t.slot));
  return hand.map((_, i) => taken.has(i));
}

/** The letters left in a hand once the pending tiles are taken out. */
export function remaining(hand: readonly string[], pending: readonly DraftTile[]): string[] {
  const used = usedSlots(hand, pending);
  return hand.filter((_, i) => !used[i]);
}

/**
 * The slot to take `letter` from: `preferred` if it holds that letter and is
 * free (the tile the player tapped), or else the first free slot with it.
 */
function pickSlot(
  hand: readonly string[],
  pending: readonly DraftTile[],
  letter: string,
  preferred?: number,
): number | null {
  const used = usedSlots(hand, pending);
  const free = (i: number) => hand[i] === letter && !used[i];
  if (preferred !== undefined && free(preferred)) return preferred;
  const i = hand.findIndex((_, n) => free(n));
  return i < 0 ? null : i;
}

/** The first square from `from` (inclusive), stepping by `sign`, with no played tile on it. */
function openSquare(board: Board, from: Cell, direction: Direction, sign: 1 | -1): Cell | null {
  const step = STEP[direction];
  for (let cell = from; inBounds(cell);) {
    if (!tileAt(board, cell.row, cell.col)) return cell;
    cell = { row: cell.row + step.row * sign, col: cell.col + step.col * sign };
  }
  return null;
}

function neighbor(cell: Cell, direction: Direction, sign: 1 | -1): Cell {
  const step = STEP[direction];
  return { row: cell.row + step.row * sign, col: cell.col + step.col * sign };
}

/**
 * Puts `letter` from the hand at the cursor, or at the first open square past
 * it, replacing any pending tile there. The cursor moves on to the next open
 * square, or stays put at the edge of the board.
 */
export function place(
  board: Board,
  hand: readonly string[],
  draft: Draft,
  letter: string,
  slot?: number,
): DraftResult {
  const target = openSquare(board, draft.cursor, draft.direction, 1);
  if (!target) return { ok: false, error: 'no-room' };

  const kept = draft.pending.filter((t) => !sameCell(t, target));
  const from = pickSlot(hand, kept, letter, slot);
  if (from === null) return { ok: false, error: 'not-in-hand' };

  const pending = [...kept, { ...target, letter, slot: from }];
  const next = openSquare(board, neighbor(target, draft.direction, 1), draft.direction, 1);
  return { ok: true, draft: { ...draft, pending, cursor: next ?? target } };
}

/**
 * Backspace: takes back the pending tile at the cursor, or else steps back to
 * the previous open square and takes back the tile there.
 */
export function erase(board: Board, draft: Draft): Draft {
  if (pendingAt(draft.pending, draft.cursor)) return removeAt(draft, draft.cursor);
  const back = openSquare(board, neighbor(draft.cursor, draft.direction, -1), draft.direction, -1);
  if (!back) return draft;
  return removeAt({ ...draft, cursor: back }, back);
}

/** Takes back the pending tile at `cell`, if there is one. */
export function removeAt(draft: Draft, cell: Cell): Draft {
  return { ...draft, pending: draft.pending.filter((t) => !sameCell(t, cell)) };
}

/** Moves the cursor one square, stopping at the edge. */
export function move(draft: Draft, direction: Direction, sign: 1 | -1): Draft {
  const next = neighbor(draft.cursor, direction, sign);
  return inBounds(next) ? { ...draft, cursor: next } : draft;
}

export function turn(draft: Draft): Draft {
  return { ...draft, direction: draft.direction === 'across' ? 'down' : 'across' };
}

/**
 * The direction to play the pending tiles in: the line they sit on when
 * there are two or more, or the cursor's direction for a single tile.
 */
export function playDirection(draft: Draft): Direction {
  const [first, ...rest] = draft.pending;
  if (!first || rest.length === 0) return draft.direction;
  if (rest.every((t) => t.row === first.row)) return 'across';
  if (rest.every((t) => t.col === first.col)) return 'down';
  return draft.direction;
}
