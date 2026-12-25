import { beforeEach, describe, expect, it } from 'vitest';
import { TARGETS } from './rules';
import {
  addScores,
  beats,
  bestOf,
  cleared,
  keepScore,
  scores,
  scoreText,
  shortestKnown,
  upNext,
} from './scores';

const [dolphin, harvest] = TARGETS;
if (!dolphin || !harvest) throw new Error('The samples come first');

beforeEach(() => {
  scores.value = { version: 1, words: [], next: null };
});

describe('scores', () => {
  it('count hints first, then letters', () => {
    expect(beats(['another'], ['thread', 'phone'])).toBe(true);
    expect(beats(['hold'], ['another'])).toBe(true);
    expect(beats(['thread', 'phone'], ['another'])).toBe(false);
    expect(beats(['hold'], ['hold'])).toBe(false);
    expect(scoreText(['hold'])).toBe('1 hint, 4 letters');
    expect(scoreText(['thread', 'phone'])).toBe('2 hints, 11 letters');
  });

  it('keep each new best, and nothing that isn’t one', () => {
    expect(keepScore(dolphin, ['thread', 'phone'], []).before).toBeNull();
    expect(keepScore(dolphin, ['another'], []).before).toEqual(['thread', 'phone']);
    expect(keepScore(dolphin, ['thread', 'phone'], []).before).toEqual(['another']);
    const kept = cleared(dolphin.id);
    expect(kept?.bests).toEqual([['thread', 'phone'], ['another']]);
    expect(kept && bestOf(kept)).toEqual(['another']);
  });

  it('move on to the next word that hasn’t been cleared', () => {
    keepScore(harvest, ['have'], []);
    expect(scores.value.next?.id).toBe('3');
    keepScore(dolphin, ['hold'], []);
    // Harvest is done already.
    expect(scores.value.next?.id).toBe('3');
    // Beating an old score doesn't change what's next.
    keepScore({ ...harvest }, ['cat'], []);
    expect(scores.value.next?.id).toBe('3');
    expect(upNext('1', ['mystery'])?.id).toBe('day1');
  });

  it('know the shortest familiar hint', () => {
    expect(dolphin.fewest).toBe(4);
    expect(shortestKnown(dolphin, ['hold'])).toBe(true);
    expect(shortestKnown(dolphin, ['another'])).toBe(false);
    // The daily's words don't come with one.
    expect(shortestKnown({}, ['hold'])).toBe(false);
  });

  it('take in what the server has', () => {
    keepScore(dolphin, ['another'], []);
    addScores(
      [
        { id: '2', word: 'harvest', bests: [['have']] },
        { id: '1', word: 'dolphin', bests: [['thread', 'phone'], ['hold']] },
      ],
      [],
    );
    expect(cleared('1')?.bests).toEqual([['thread', 'phone'], ['another'], ['hold']]);
    expect(scores.value.words.map((w) => w.id)).toEqual(['1', '2']);
    // Harvest was next here until then.
    expect(scores.value.next?.id).toBe('3');
  });
});
