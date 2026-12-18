import type { Turn } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { describeError, describeSquare, describeTurn, tally, turnLabel } from './describe';

const names = { 1: 'Mike', 2: 'Sam' };

describe('describing the game in words', () => {
  it('reads a hint tile by tile, from where its word starts', () => {
    const turn: Turn = {
      kind: 'hint',
      seat: 2,
      word: 'stove',
      start: { row: 0, col: 5 },
      direction: 'down',
      tiles: [
        { row: 0, col: 5, letter: 's', color: 'yellow' },
        { row: 1, col: 5, letter: 't', color: 'yellow' },
        { row: 2, col: 5, letter: 'o', color: 'grey' },
        { row: 3, col: 5, letter: 'v', color: 'green' },
      ],
      crossWords: [],
    };
    expect(describeTurn(turn, names)).toBe(
      'Sam played STOVE, down from row 1, column 6. S in the word, T in the word, O not in the word, V right spot.',
    );
  });

  it('reads guesses and passes', () => {
    expect(describeTurn({ kind: 'guess', seat: 1, guess: 'harvest', correct: true }, names)).toBe(
      'Mike guessed HARVEST. Solved!',
    );
    expect(describeTurn({ kind: 'guess', seat: 1, guess: 'hardest', correct: false }, names)).toBe(
      'Mike guessed HARDEST. Not it.',
    );
    expect(describeTurn({ kind: 'pass', seat: 2 }, names)).toBe('Sam passed.');
  });

  it('names every square, played, pending or empty', () => {
    const cell = { row: 4, col: 2 };
    expect(describeSquare({ cell })).toBe('Row 5, column 3, empty');
    expect(describeSquare({ cell, pending: 'h' })).toBe('Row 5, column 3, H, not played yet');
    expect(describeSquare({ cell, played: { letter: 'h', color: 'green', by: 'Sam' } })).toBe(
      'Row 5, column 3, H, right spot, from Sam',
    );
  });

  it('tallies colors, leaving out zeros', () => {
    expect(tally(['green', 'yellow', 'green'])).toBe('2 right spot, 1 in the word');
  });

  it('counts turns against the cap, and past it', () => {
    expect(turnLabel(3)).toBe('Turn 3 of 9');
    expect(turnLabel(11)).toBe('Turn 11, past 9');
  });

  it('explains a refused move plainly', () => {
    const context = { partner: 'Sam', length: 7 };
    expect(describeError('not-a-word', 'stovx', context)).toBe('STOVX isn’t in the word list.');
    expect(describeError('gives-away-secret', 'dolphins', context)).toBe(
      'DOLPHINS gives away Sam’s word. Try another.',
    );
  });
});
