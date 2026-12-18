import { describe, expect, it } from 'vitest';
import { colorWord } from './color';

describe('colorWord', () => {
  it('colors by position from the start of the hint', () => {
    expect(colorWord('hare', 'harvest')).toEqual(['green', 'green', 'green', 'yellow']);
    expect(colorWord('stove', 'harvest')).toEqual(['yellow', 'yellow', 'grey', 'green', 'green']);
  });

  it('greys a letter the secret has no copies left of', () => {
    // ABANDON has two Ns; the third N is grey.
    expect(colorWord('nnn', 'abandon')).toEqual(['yellow', 'yellow', 'grey']);
  });

  it('lets greens claim a repeated letter before yellows', () => {
    // The secret's only E is claimed by the green, so the earlier E is grey, not yellow.
    expect(colorWord('xxxee', 'abcde')).toEqual(['grey', 'grey', 'grey', 'grey', 'green']);
    expect(colorWord('eeee', 'element')).toEqual(['green', 'yellow', 'green', 'grey']);
  });

  it('only yellows letters past the end of the secret', () => {
    expect(colorWord('abcdefghi', 'hiccups')).toEqual([
      'grey',
      'grey',
      'green',
      'grey',
      'grey',
      'grey',
      'grey',
      'yellow',
      'yellow',
    ]);
  });
});
