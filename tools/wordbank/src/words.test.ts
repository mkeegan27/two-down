import { describe, expect, it } from 'vitest';
import { isInflected } from './words.ts';

const dictionary = new Set([
  'story',
  'study',
  'happy',
  'bake',
  'big',
  'hard',
  'earn',
  'carry',
  'harvest',
]);

describe('isInflected', () => {
  it.each(['stories', 'studied', 'happily', 'happiest', 'baked', 'baking', 'harvests', 'hardly'])(
    'drops %s',
    (word) => {
      expect(isInflected(word, dictionary)).toBe(true);
    },
  );

  it.each(['harvest', 'earnest', 'carrier', 'biggest'])('keeps %s for hand review', (word) => {
    expect(isInflected(word, dictionary)).toBe(false);
  });
});
