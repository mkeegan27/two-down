import { describe, expect, it } from 'vitest';
import { parseClientMessage } from './protocol';

const parse = (value: unknown) => parseClientMessage(JSON.stringify(value));

describe('parseClientMessage', () => {
  it('reads moves, lowercasing the word', () => {
    expect(parse({ type: 'move', turn: 3, move: { kind: 'hint', word: 'Hare' } })).toEqual({
      type: 'move',
      turn: 3,
      move: { kind: 'hint', word: 'hare' },
    });
    expect(parse({ type: 'move', turn: 1, move: { kind: 'guess', word: 'dolphin' } })).toEqual({
      type: 'move',
      turn: 1,
      move: { kind: 'guess', word: 'dolphin' },
    });
    expect(parse({ type: 'move', turn: 9, move: { kind: 'pass', word: 'x' } })).toEqual({
      type: 'move',
      turn: 9,
      move: { kind: 'pass' },
    });
  });

  it('reads a reveal and its answer', () => {
    expect(parse({ type: 'reveal' })).toEqual({ type: 'reveal' });
    expect(parse({ type: 'keep-playing' })).toEqual({ type: 'keep-playing' });
    expect(parse({ type: 'looking', here: false })).toEqual({ type: 'looking', here: false });
    expect(parse({ type: 'looking' })).toBeNull();
  });

  it('reads how many letters are down, and nothing about which', () => {
    const spelling = { type: 'spelling', turn: 2, kind: 'hint', count: 3 };
    expect(parse({ ...spelling, word: 'har' })).toEqual(spelling);
    expect(parse({ ...spelling, count: 0 })).toEqual({ ...spelling, count: 0 });
  });

  it('reads a knock, and where it was', () => {
    expect(parse({ type: 'knock', x: 0, y: 100, text: 'hi' })).toEqual({
      type: 'knock',
      x: 0,
      y: 100,
    });
  });

  it('refuses anything else', () => {
    for (const bad of [
      JSON.stringify({ type: 'spelling', turn: 1, kind: 'hint', count: 16 }),
      JSON.stringify({ type: 'spelling', turn: 1, kind: 'hint', count: -1 }),
      JSON.stringify({ type: 'spelling', turn: 1, kind: 'hint', count: 1.5 }),
      JSON.stringify({ type: 'spelling', turn: 1, kind: 'pass', count: 1 }),
      JSON.stringify({ type: 'spelling', kind: 'hint', count: 1 }),
      JSON.stringify({ type: 'knock' }),
      JSON.stringify({ type: 'knock', x: 101, y: 5 }),
      JSON.stringify({ type: 'knock', x: 5, y: -1 }),
      JSON.stringify({ type: 'knock', x: 5.5, y: 5 }),
      'not json',
      '[]',
      'null',
      JSON.stringify({ type: 'move', turn: 0, move: { kind: 'pass' } }),
      JSON.stringify({ type: 'move', turn: 1.5, move: { kind: 'pass' } }),
      JSON.stringify({ type: 'move', turn: 1, move: { kind: 'hint', word: 'ha re' } }),
      JSON.stringify({ type: 'move', turn: 1, move: { kind: 'hint', word: '' } }),
      JSON.stringify({ type: 'move', turn: 1, move: { kind: 'swap' } }),
      JSON.stringify({ type: 'move', turn: 1 }),
      JSON.stringify({ type: 'chat', text: 'its harvest' }),
      `{"type":"reveal","pad":"${'x'.repeat(600)}"}`,
    ]) {
      expect(parseClientMessage(bad), bad.slice(0, 60)).toBeNull();
    }
    expect(parseClientMessage(42)).toBeNull();
  });
});

describe('words nobody could play', () => {
  it('refuses letters outside a to z, and words longer than any hand', () => {
    for (const word of ['café', 'ha-re', 'x'.repeat(16), '1234', 'ｈａｒｅ', 7, null]) {
      expect(
        parse({ type: 'move', turn: 1, move: { kind: 'guess', word } }),
        String(word),
      ).toBeNull();
    }
  });
});
