import { describe, expect, it } from 'vitest';
import { GRID_SIZE, WORD_LENGTHS, handSize } from './index';

describe('ruleset constants', () => {
  it('gives an 11-tile hand for a 7-letter word', () => {
    expect(handSize(7)).toBe(11);
  });

  it('fits the longest secret word on the board', () => {
    expect(Math.max(...WORD_LENGTHS)).toBeLessThanOrEqual(GRID_SIZE);
  });
});
