/**
 * Made-up puzzles for tests, enough of them that a long run never uses up a
 * pool. The answers aren't words, so they can never be real ones. Every hand
 * can spell "seat".
 */

const LETTERS = 'bcdfghjklm';

/** A nonsense word for `n`, `length` letters long, that no other `n` has. */
const nonsense = (n: number, length: number) =>
  String(n)
    .padStart(length, '0')
    .replace(/\d/g, (d) => LETTERS[Number(d)] ?? '');

const pool = (count: number, length: number, decoys: string) =>
  Array.from({ length: count }, (_, i) => ({
    words: [2 * i, 2 * i + 1].map((n) => ({ word: nonsense(n, length), decoys })),
  }));

export const madeUp = (extras = 600) => ({
  sample: true,
  schedule: {
    start: '2026-12-01',
    puzzles: pool(60, 7, 'aestr').map((p, i) => ({
      date: new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
      ...p,
    })),
  },
  practice: { puzzles: pool(10, 5, 'aest') },
  extra: { puzzles: pool(extras, 6, 'aest') },
});
