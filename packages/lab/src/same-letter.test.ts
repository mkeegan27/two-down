import { deal, slotView, takeMessage, type Seat, type SlotGame } from '@two-down/pair';
import { expect, test } from 'vitest';
import { rulesOf, sameLetter, type SameLetterView } from './index.ts';

const words = { isWord: () => true };
const team = { names: { 1: 'Sam', 2: 'Maya' }, online: { 1: true, 2: true } };
const start = () => deal('same-letter', sameLetter, 'pair', 1);
const seen = (game: SlotGame, seat: Seat) =>
  slotView(game, sameLetter, seat, team).view as SameLetterView;

function pick(game: SlotGame, seat: Seat, letter: string): SlotGame {
  const message = { type: 'move', n: game.n, move: { pick: letter } } as const;
  const after = takeMessage(game, sameLetter, 'pair', seat, message, words);
  if ('type' in after) throw new Error(after.text ?? after.reason);
  return after;
}

test('five different letters, the same for the same pair', () => {
  const { letters } = seen(start(), 1);
  expect(new Set(letters).size).toBe(5);
  expect(seen(start(), 2).letters).toEqual(letters);
  expect(seen(deal('same-letter', sameLetter, 'pair', 2), 1).letters).not.toEqual(letters);
});

test('a pick stays secret until both have picked', () => {
  const [a = '', b = ''] = seen(start(), 1).letters;
  const one = pick(start(), 1, a);
  expect(seen(one, 1)).toMatchObject({ pick: a, partnerPicked: false });
  expect(seen(one, 2)).toMatchObject({ pick: null, partnerPicked: true, rounds: [] });
  expect(() => pick(one, 1, b)).toThrow('not-your-move');

  const both = pick(one, 2, b);
  expect(seen(both, 2)).toMatchObject({ pick: null, rounds: [{ yours: b, theirs: a }] });
  expect(sameLetter.next(both.state as never)).toBe('either');
});

test('the same letter wins, and nothing can be picked after it', () => {
  const [a = ''] = seen(start(), 1).letters;
  const won = pick(pick(start(), 2, a), 1, a);
  expect(slotView(won, sameLetter, 1, team).next).toBe('over');
  expect(() => pick(won, 1, a)).toThrow('not-your-move');
});

test('only its own letters count', () => {
  expect(() => pick(start(), 1, '?')).toThrow('Pick one of the five letters.');
  expect(sameLetter.read({ pick: 3 })).toBeNull();
  expect(sameLetter.read(null)).toBeNull();
});

test('games are found by name, and nothing else is', () => {
  expect(rulesOf('same-letter')).toBe(sameLetter);
  expect(rulesOf('constructor')).toBeUndefined();
});
