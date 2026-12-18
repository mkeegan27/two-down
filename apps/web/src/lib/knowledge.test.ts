import { colorWord } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { knowledge } from './knowledge';

const clue = (word: string, secret: string) => ({ word, colors: colorWord(word, secret) });

describe('what the hints say about a word', () => {
  it('pins greens to their spot and lists the rest', () => {
    const k = knowledge(7, [clue('hold', 'dolphin'), clue('pine', 'dolphin')]);
    expect(k.known).toEqual([null, 'o', 'l', null, null, null, null]);
    expect(k.elsewhere).toEqual(['d', 'h', 'i', 'n', 'p']);
    expect(k.absent).toEqual(['e']);
    expect(k.letters.get('o')).toBe('right');
    expect(k.letters.get('h')).toBe('present');
  });

  it('drops a letter from "elsewhere" once a later hint pins it', () => {
    const k = knowledge(7, [clue('hare', 'harvest'), clue('shave', 'harvest')]);
    expect(k.known).toEqual(['h', 'a', 'r', 'v', 'e', null, null]);
    expect(k.elsewhere).toEqual(['s']);
    expect(k.absent).toEqual([]);
  });

  it('keeps the best state when a letter shows twice', () => {
    // GEESE against HARVEST: the last E is right, the other two are grey.
    const k = knowledge(7, [clue('geese', 'harvest')]);
    expect(k.letters.get('e')).toBe('right');
    expect(k.absent).toEqual(['g']);
  });

  it('knows nothing before the first hint', () => {
    const k = knowledge(7, []);
    expect(k.known.every((l) => l === null)).toBe(true);
    expect(k.elsewhere).toEqual([]);
  });
});
