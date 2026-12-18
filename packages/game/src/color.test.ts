import { describe, expect, it } from 'vitest';
import { colorPlay } from './color';

const all = (word: string) => Array.from(word).map((_, i) => i);

describe('colorPlay', () => {
  it('colors by position in the word just played', () => {
    expect(colorPlay('hare', all('hare'), 'harvest')).toEqual([
      'green',
      'green',
      'green',
      'yellow',
    ]);
  });

  it('colors only the placed tiles, keeping positions from the whole word', () => {
    // HOLD down from a partner's H: O and L land 2nd and 3rd, like DOLPHIN.
    expect(colorPlay('hold', [1, 2, 3], 'dolphin')).toEqual(['green', 'green', 'yellow']);
  });

  it('greys a letter the secret has no copies left of', () => {
    // ABANDON has two Ns; the third placed N is grey.
    expect(colorPlay('nnn', [0, 1, 2], 'abandon')).toEqual(['yellow', 'yellow', 'grey']);
  });

  it('lets greens claim a repeated letter before yellows', () => {
    // The secret's only E is claimed by the green, so the earlier E is grey, not yellow.
    expect(colorPlay('xxxee', [3, 4], 'abcde')).toEqual(['grey', 'green']);
    expect(colorPlay('eeee', [0, 1, 2, 3], 'element')).toEqual([
      'green',
      'yellow',
      'green',
      'grey',
    ]);
  });

  it('ignores tiles already on the board when counting copies', () => {
    // The E at index 0 was already there, so the placed E still gets the secret's only E.
    expect(colorPlay('ee', [1], 'xe')).toEqual(['green']);
    expect(colorPlay('ee', [1], 'ex')).toEqual(['yellow']);
  });

  it('greys letters past the end of the secret unless they appear in it', () => {
    expect(colorPlay('abcdefghi', [7, 8], 'hiccups')).toEqual(['yellow', 'yellow']);
    expect(colorPlay('abcdefghz', [8], 'hiccups')).toEqual(['grey']);
  });
});
