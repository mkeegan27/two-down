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

  it('plays both words together, then the chord, at any length', () => {
    for (const pair of [words, { 1: 'velvet', 2: 'dolphins' }, { 1: 'dolphins', 2: 'velvet' }]) {
      const { words: line, end } = composeTune(pair);
      for (const seat of [1, 2] as const) {
        const times = line[seat].map((n) => n.at);
        expect(times).toHaveLength(pair[seat].length);
        expect(times[0]).toBe(0);
        // Each letter after the one before it, and the chord after them all.
        [...times.slice(1), end].forEach((at, i) => {
          expect(at).toBeGreaterThan(times[i] ?? 0);
        });
      }
    }
  });

  it('comes out the same every time, and differently for other words', () => {
    expect(composeTune(words)).toEqual(composeTune({ ...words }));
    expect(composeTune(words)).not.toEqual(composeTune({ 1: words[2], 2: words[1] }));
  });
});
