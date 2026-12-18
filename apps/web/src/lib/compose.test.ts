import { emptyBoard, type Board } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import {
  emptyDraft,
  erase,
  place,
  playDirection,
  remaining,
  usedSlots,
  type Draft,
} from './compose';

const hand = ['a', 'e', 'h', 'r', 's', 't'];

function boardWith(...tiles: [number, number, string][]): Board {
  const board = emptyBoard();
  for (const [row, col, letter] of tiles) {
    const line = board[row];
    if (line) line[col] = { letter, seat: 1, color: 'grey', turn: 1 };
  }
  return board;
}

function typeWord(board: Board, draft: Draft, word: string): Draft {
  for (const letter of word) {
    const result = place(board, hand, draft, letter);
    if (!result.ok) throw new Error(`${letter}: ${result.error}`);
    draft = result.draft;
  }
  return draft;
}

describe('composing a hint', () => {
  it('types across from the cursor and steps on', () => {
    const draft = typeWord(emptyBoard(), { ...emptyDraft(), cursor: { row: 4, col: 2 } }, 'hare');
    expect(draft.pending).toEqual([
      { row: 4, col: 2, letter: 'h', slot: 2 },
      { row: 4, col: 3, letter: 'a', slot: 0 },
      { row: 4, col: 4, letter: 'r', slot: 3 },
      { row: 4, col: 5, letter: 'e', slot: 1 },
    ]);
    expect(draft.cursor).toEqual({ row: 4, col: 6 });
  });

  it('skips squares that already hold a played tile', () => {
    const board = boardWith([4, 3, 'o']);
    const draft = typeWord(board, { ...emptyDraft(), cursor: { row: 4, col: 2 } }, 'st');
    // S, then the played O is skipped, then T: the word reads S O T.
    expect(draft.pending.map((t) => t.col)).toEqual([2, 4]);
  });

  it('only places letters still in the hand', () => {
    const draft = typeWord(emptyBoard(), emptyDraft(), 'a');
    expect(place(emptyBoard(), hand, draft, 'a')).toEqual({ ok: false, error: 'not-in-hand' });
    expect(place(emptyBoard(), hand, draft, 'z')).toEqual({ ok: false, error: 'not-in-hand' });
  });

  it('replaces a pending tile typed over, returning the old one', () => {
    let draft = typeWord(emptyBoard(), emptyDraft(), 'a');
    draft = typeWord(emptyBoard(), { ...draft, cursor: emptyDraft().cursor }, 'e');
    expect(draft.pending.map((t) => t.letter)).toEqual(['e']);
    expect(remaining(hand, draft.pending)).toEqual(['a', 'h', 'r', 's', 't']);
  });

  it('stays put at the edge of the board', () => {
    const draft = typeWord(emptyBoard(), { ...emptyDraft(), cursor: { row: 0, col: 10 } }, 'a');
    expect(draft.cursor).toEqual({ row: 0, col: 10 });
    expect(place(boardWith([0, 10, 'x']), hand, draft, 'e')).toMatchObject({ ok: false });
  });

  it('backspace takes back the tile at the cursor, or steps back to one', () => {
    let draft = typeWord(emptyBoard(), { ...emptyDraft(), cursor: { row: 2, col: 2 } }, 'he');
    draft = erase(emptyBoard(), draft);
    expect(draft.pending.map((t) => t.letter)).toEqual(['h']);
    expect(draft.cursor).toEqual({ row: 2, col: 3 });
    draft = erase(emptyBoard(), { ...draft, cursor: { row: 2, col: 2 } });
    expect(draft.pending).toEqual([]);
  });

  it('plays tiles along the line they sit on', () => {
    const down = typeWord(emptyBoard(), { ...emptyDraft(), direction: 'down' }, 'he');
    expect(playDirection({ ...down, direction: 'across' })).toBe('down');
    const one = typeWord(emptyBoard(), { ...emptyDraft(), direction: 'down' }, 'h');
    expect(playDirection(one)).toBe('down');
  });

  it('marks the hand slots that are out on the board, one per tile', () => {
    expect(usedSlots(['a', 'a', 'e'], [{ row: 0, col: 0, letter: 'a', slot: 1 }])).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('takes a repeated letter from the slot that was tapped', () => {
    const twoAs = ['a', 'a', 'e'];
    const tapped = place(emptyBoard(), twoAs, emptyDraft(), 'a', 1);
    expect(tapped.ok && usedSlots(twoAs, tapped.draft.pending)).toEqual([false, true, false]);
    // Typed, or the tapped slot is already out: the first free one.
    const typed = place(emptyBoard(), twoAs, emptyDraft(), 'a');
    expect(typed.ok && usedSlots(twoAs, typed.draft.pending)).toEqual([true, false, false]);
  });
});
