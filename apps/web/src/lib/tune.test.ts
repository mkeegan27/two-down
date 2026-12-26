import { describe, expect, it } from 'vitest';
import { composeTune, noteOf } from './tune';

const words = { 1: 'dolphin', 2: 'harvest' };

describe('the tune a game ends on', () => {
  it('gives every letter a note of its own, the same in any word', () => {
    const { words: line } = composeTune(words);
    for (const seat of [1, 2] as const) {
      expect(line[seat].map((n) => n.midi)).toEqual(Array.from(words[seat], noteOf));
    }
    expect(noteOf('H')).toBe(noteOf('h'));
    // Every letter is on the list, and all of them are in one pentatonic scale.
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      expect([0, 2, 4, 7, 9]).toContain(noteOf(letter) % 12);
    }
  });

  it('plays one word, then the other, then the chord, at any length', () => {
    for (const pair of [words, { 1: 'velvet', 2: 'dolphins' }, { 1: 'dolphins', 2: 'velvet' }]) {
      const { words: line, end } = composeTune(pair);
      const times = [...line[1], ...line[2]].map((n) => n.at);
      expect(times).toHaveLength(pair[1].length + pair[2].length);
      times.slice(1).forEach((at, i) => {
        expect(at).toBeGreaterThan(times[i] ?? 0);
      });
      expect(times[0]).toBe(0);
      expect(end).toBeGreaterThan(times.at(-1) ?? 0);
    }
  });

  it('comes out the same every time, and differently for other words', () => {
    expect(composeTune(words)).toEqual(composeTune({ ...words }));
    expect(composeTune(words)).not.toEqual(composeTune({ 1: words[2], 2: words[1] }));
  });
});
