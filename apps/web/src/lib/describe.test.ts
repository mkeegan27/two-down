import type { Turn } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import {
  describeBestHint,
  describeError,
  describeFull,
  describeKnowledge,
  describeRow,
  describeTurn,
  tally,
  turnLabel,
} from './describe';

const names = { 1: 'Maya', 2: 'Sam' };

describe('describing the game in words', () => {
  it('reads a hint letter by letter', () => {
    const turn: Turn = {
      kind: 'hint',
      seat: 2,
      word: 'stove',
      colors: ['yellow', 'yellow', 'grey', 'green', 'green'],
    };
    expect(describeTurn(turn, names)).toBe(
      'Sam played STOVE. S in the word, T in the word, O not in the word, V right spot, E right spot.',
    );
  });

  it('reads guesses and passes', () => {
    expect(describeTurn({ kind: 'guess', seat: 1, guess: 'harvest', correct: true }, names)).toBe(
      'Maya guessed HARVEST. Solved!',
    );
    expect(describeTurn({ kind: 'guess', seat: 1, guess: 'hardest', correct: false }, names)).toBe(
      'Maya guessed HARDEST. Not it.',
    );
    expect(describeTurn({ kind: 'pass', seat: 2 }, names)).toBe('Sam passed.');
  });

  it('reads a clue row', () => {
    expect(describeRow('hare', ['green', 'green', 'green', 'yellow'])).toBe(
      'HARE: H right spot, A right spot, R right spot, E in the word.',
    );
  });

  it('tallies colors, leaving out zeros', () => {
    expect(tally(['green', 'yellow', 'green'])).toBe('2 right spot, 1 in the word');
  });

  it('counts turns against the cap, and past it', () => {
    expect(turnLabel(3)).toBe('Turn 3 of 9');
    expect(turnLabel(11)).toBe('Turn 11, past 9');
    expect(turnLabel(5, true)).toBe('Solved in 5 turns');
  });

  it('explains a refused move plainly', () => {
    const context = { partner: 'Sam', length: 7 };
    expect(describeError('not-a-word', 'stovx', context)).toBe('STOVX isn’t in the word list.');
    expect(describeError('gives-away-secret', 'dolphins', context)).toBe(
      'DOLPHINS gives away Sam’s word. Try another.',
    );
    expect(describeError('partners-word', undefined, context)).toBe(
      'That’s Sam’s word. Yours is still hidden.',
    );
    expect(describeError('too-short', undefined, context)).toBe('A hint needs at least 3 letters.');
  });

  it('says what the best hint did', () => {
    const hint = { kind: 'hint' as const, seat: 1 as const, word: 'hare', colors: [] };
    expect(describeBestHint({ hint, placed: 3, found: 1 }, 'Sam’s')).toBe(
      'Sam’s HARE placed 3 letters and found 1 more.',
    );
    expect(describeBestHint({ hint, placed: 3, found: 1 }, 'Sam’s', 'harvest')).toBe(
      'Sam’s HARE for HARVEST placed 3 letters and found 1 more.',
    );
    expect(describeBestHint({ hint, placed: 1, found: 0 }, 'Your')).toBe(
      'Your HARE placed 1 letter.',
    );
    expect(describeBestHint({ hint, placed: 0, found: 2 }, 'Your')).toBe(
      'Your HARE found 2 letters.',
    );
  });

  it('reads what the hints say about a word', () => {
    expect(
      describeKnowledge({
        known: [null, 'o', 'l', null, null, null, null],
        elsewhere: ['d', 'h'],
        absent: ['e'],
      }),
    ).toBe('2nd letter O, 3rd letter L. Also in it: D, H. Not in it: E.');
    expect(describeKnowledge({ known: [null, null], elsewhere: [], absent: [] })).toBe(
      'Nothing known yet.',
    );
  });
});

describe('when 2 Down is full', () => {
  it('says when to come back, in the player’s own time', () => {
    const now = new Date('2026-12-28T20:15:00Z');
    const reset = new Date('2026-12-29T00:00:00Z');
    const said = describeFull('today', now);
    expect(said).toMatch(/^2 Down is full right now\. Try again after \d{1,2}(:\d\d)? [AP]M\.$/);
    expect(said).toContain(`after ${reset.getHours() % 12 || 12}`);
  });

  it('makes no promise about a spending limit', () => {
    expect(describeFull('later')).toBe('2 Down is full right now. Try again later.');
  });
});
