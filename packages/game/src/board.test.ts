import { describe, expect, it } from 'vitest';
import type { Board, Direction, TileDrop } from './board';
import { emptyBoard, readPlacement } from './board';
import { GRID_SIZE } from './index';

function drops(word: string, row: number, col: number, direction: Direction): TileDrop[] {
  return Array.from(word).map((letter, i) =>
    direction === 'across' ? { row, col: col + i, letter } : { row: row + i, col, letter },
  );
}

function put(board: Board, tiles: TileDrop[]): Board {
  const next = board.map((r) => [...r]);
  for (const { row, col, letter } of tiles) {
    const line = next[row];
    if (line) line[col] = { letter, seat: 1, color: 'grey', turn: 1 };
  }
  return next;
}

describe('readPlacement', () => {
  it('reads the first word anywhere on an empty board', () => {
    const result = readPlacement(emptyBoard(), drops('hare', 4, 2, 'across'), 'across');
    expect(result).toEqual({
      ok: true,
      placement: {
        main: {
          word: 'hare',
          start: { row: 4, col: 2 },
          direction: 'across',
          placed: [0, 1, 2, 3],
        },
        cross: [],
      },
    });
  });

  it('extends through tiles already on the board', () => {
    const board = put(emptyBoard(), drops('hare', 4, 2, 'across'));
    const result = readPlacement(board, drops('old', 5, 2, 'down'), 'down');
    expect(result.ok && result.placement.main).toMatchObject({ word: 'hold', placed: [1, 2, 3] });
  });

  it('fills a gap with a board tile', () => {
    const board = put(emptyBoard(), [{ row: 0, col: 1, letter: 'a' }]);
    const tiles = [
      { row: 0, col: 0, letter: 'c' },
      { row: 0, col: 2, letter: 't' },
    ];
    const result = readPlacement(board, tiles, 'across');
    expect(result.ok && result.placement.main).toMatchObject({ word: 'cat', placed: [0, 2] });
  });

  it('reports crosswise words', () => {
    const board = put(emptyBoard(), drops('at', 0, 1, 'across'));
    // OX under AT makes AO and TX downward.
    const result = readPlacement(board, drops('ox', 1, 1, 'across'), 'across');
    expect(result.ok && result.placement.cross.map((w) => w.word)).toEqual(['ao', 'tx']);
  });

  it('takes a single tile in the chosen direction', () => {
    const board = put(emptyBoard(), drops('at', 0, 0, 'across'));
    const result = readPlacement(board, [{ row: 0, col: 2, letter: 'e' }], 'across');
    expect(result.ok && result.placement.main.word).toBe('ate');
    expect(readPlacement(board, [{ row: 0, col: 2, letter: 'e' }], 'down')).toEqual({
      ok: false,
      error: 'too-short',
    });
  });

  it.each<[string, TileDrop[], Direction, string, Board?]>([
    ['no tiles', [], 'across', 'no-tiles'],
    ['a non-letter', [{ row: 0, col: 0, letter: '1' }], 'across', 'bad-letter'],
    ['off the board', drops('ab', 0, GRID_SIZE - 1, 'across'), 'across', 'off-board'],
    ['a negative cell', drops('ab', -1, 0, 'across'), 'across', 'off-board'],
    [
      'two tiles on one cell',
      [
        { row: 0, col: 0, letter: 'a' },
        { row: 0, col: 0, letter: 'b' },
      ],
      'across',
      'same-cell',
    ],
    [
      'a bent line',
      [...drops('ab', 0, 0, 'across'), { row: 1, col: 1, letter: 'c' }],
      'across',
      'not-in-line',
    ],
    ['a line in the other direction', drops('ab', 0, 0, 'down'), 'across', 'not-in-line'],
    [
      'a gap',
      [
        { row: 0, col: 0, letter: 'a' },
        { row: 0, col: 2, letter: 'b' },
      ],
      'across',
      'gap',
    ],
    ['a one-letter word', [{ row: 0, col: 0, letter: 'a' }], 'across', 'too-short'],
    [
      'a covered cell',
      drops('ab', 0, 0, 'across'),
      'across',
      'occupied',
      put(emptyBoard(), [{ row: 0, col: 1, letter: 'x' }]),
    ],
    [
      'a word off on its own',
      drops('ab', 8, 8, 'across'),
      'across',
      'not-connected',
      put(emptyBoard(), drops('at', 0, 0, 'across')),
    ],
  ])('rejects %s', (_, tiles, direction, error, board = emptyBoard()) => {
    expect(readPlacement(board, tiles, direction)).toEqual({ ok: false, error });
  });
});
