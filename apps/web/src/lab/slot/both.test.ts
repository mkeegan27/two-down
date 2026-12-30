import type { PairGame, Seat, SlotRefusal, SlotView } from '@two-down/pair';
import { expect, test } from 'vitest';
import { bothSides } from './both';

/** Either player adds a word to one list. */
const list: PairGame<string[], string, string[]> = {
  version: 1,
  begin: () => [],
  read: (raw) => (typeof raw === 'string' ? raw : null),
  words: (word) => [word],
  play: (state, _, word, words) =>
    words.isWord(word) ? { state: [...state, word] } : { refused: 'Not a word.' },
  view: (state) => state,
  next: () => 'either',
};

function setUp(look: (words: string[]) => Promise<{ isWord: (word: string) => boolean }>) {
  const sent: Record<Seat, (SlotView | SlotRefusal)[]> = { 1: [], 2: [] };
  const room = bothSides({
    name: 'list',
    rules: list,
    seed: 'x',
    look,
    send: (seat, reply) => sent[seat].push(reply),
  });
  return { room, sent };
}

test('each side hears of the other’s moves, in the order they were made', async () => {
  // The first word takes longest to look up.
  let wait = 20;
  const { room, sent } = setUp(async () => {
    await new Promise((done) => setTimeout(done, (wait -= 10)));
    return { isWord: (word) => word !== 'nxxz' };
  });
  room.arrive(1);
  expect(sent[1].at(-1)).toMatchObject({ seat: 1, view: [], team: { online: { 2: false } } });
  room.arrive(2);
  expect(sent[1].at(-1)).toMatchObject({ team: { online: { 1: true, 2: true } } });

  void room.hear(1, { type: 'move', n: 1, move: 'seat' });
  await room.hear(2, { type: 'move', n: 1, move: 'tea' });
  expect(sent[1].at(-1)).toMatchObject({ seat: 1, view: ['seat', 'tea'] });
  expect(sent[2].at(-1)).toMatchObject({ seat: 2, view: ['seat', 'tea'] });

  await room.hear(2, { type: 'move', n: 1, move: 'nxxz' });
  expect(sent[2].at(-1)).toMatchObject({ type: 'refused', text: 'Not a word.' });
  expect(sent[1].at(-1)).toMatchObject({ type: 'view' });
});

test('a word that can’t be looked up isn’t played, and the game goes on', async () => {
  const { room, sent } = setUp(() => Promise.reject(new Error('offline')));
  room.arrive(1);
  await room.hear(1, { type: 'move', n: 1, move: 'seat' });
  expect(sent[1].at(-1)).toMatchObject({ type: 'refused', reason: 'rules' });
  await room.hear(1, { type: 'again', n: 1 });
  expect(sent[1].at(-1)).toMatchObject({ type: 'view', n: 2 });
});
