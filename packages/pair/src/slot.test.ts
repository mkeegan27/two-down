import { expect, test } from 'vitest';
import {
  chance,
  deal,
  readSlotMessage,
  takeMessage,
  upToDate,
  type PairGame,
  type SlotMessage,
} from './slot.ts';

/** Takes turns adding a word to a list. */
const list: PairGame<string[], string, number> = {
  version: 3,
  begin: () => [],
  read: (raw) => (typeof raw === 'string' ? raw : null),
  words: (word) => [word],
  play: (state, _, word, words) =>
    words.isWord(word) ? { state: [...state, word] } : { refused: `${word} isn’t a word.` },
  view: (state) => state.length,
  next: (state) => (state.length === 3 ? 'over' : state.length % 2 === 0 ? 1 : 2),
};
const words = { isWord: (word: string) => word !== 'nxxz' };
const start = () => deal('list', list, 'pair', 1);
const from = (seat: 1 | 2, message: SlotMessage, game = start()) =>
  takeMessage(game, list, 'pair', seat, message, words);

test('a move is played only by whoever’s move it is', () => {
  const move = { type: 'move', n: 1, move: 'seat' } as const;
  expect(from(1, move)).toEqual({ ...start(), state: ['seat'] });
  expect(from(2, move)).toEqual({ type: 'refused', reason: 'not-your-move' });
  const over = { ...start(), state: ['a', 'b', 'c'] };
  expect(from(1, move, over)).toMatchObject({ reason: 'not-your-move' });
});

test('the game’s own refusals say why', () => {
  expect(from(1, { type: 'move', n: 1, move: 'nxxz' })).toEqual({
    type: 'refused',
    reason: 'rules',
    text: 'nxxz isn’t a word.',
  });
  expect(from(1, { type: 'move', n: 1, move: 7 })).toMatchObject({ reason: 'bad-message' });
});

test('a new game replaces only the one it was asked for from', () => {
  const second = from(2, { type: 'again', n: 1 });
  expect(second).toMatchObject({ n: 2, state: [] });
  // Both tapped at once.
  expect(from(1, { type: 'again', n: 1 }, second as never)).toMatchObject({ reason: 'old-game' });
  expect(from(1, { type: 'move', n: 1, move: 'seat' }, second as never)).toMatchObject({
    reason: 'old-game',
  });
});

test('a game from before the rules changed starts over', () => {
  expect(upToDate(start(), list, 'pair')).toEqual(start());
  const old = { ...start(), version: 2, state: 'who knows' };
  expect(upToDate(old, list, 'pair')).toMatchObject({ n: 2, version: 3, state: [] });
});

test('messages that aren’t messages are turned away', () => {
  expect(readSlotMessage({ type: 'again', n: 2, more: 1 })).toEqual({ type: 'again', n: 2 });
  for (const raw of [null, 'again', { type: 'again' }, { type: 'move', n: 1 }, { type: 'x', n: 1 }])
    expect(readSlotMessage(raw)).toBeNull();
  expect(readSlotMessage({ type: 'again', n: 0 })).toBeNull();
});

test('chance repeats for the same seed', () => {
  const some = (seed: string) => Array.from({ length: 5 }, chance(seed));
  expect(some('a')).toEqual(some('a'));
  expect(some('a')).not.toEqual(some('b'));
  expect(some('a').every((x) => x >= 0 && x < 1)).toBe(true);
});
