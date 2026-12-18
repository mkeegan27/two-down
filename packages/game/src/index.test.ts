import { describe, expect, it } from 'vitest';
import { MIN_HINT_LENGTH, WORD_LENGTHS, handSize } from './index';

describe('ruleset constants', () => {
  it('gives an 11-tile hand for a 7-letter word', () => {
    expect(handSize(7)).toBe(11);
  });

  it('leaves room in every hand for a hint', () => {
    expect(handSize(WORD_LENGTHS[0])).toBeGreaterThan(MIN_HINT_LENGTH);
  });
});
