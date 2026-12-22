/**
 * What the hints so far say about a word: the letters pinned to a spot, the
 * ones that are in it somewhere else, and the ones that aren't in it at all.
 * The turn screen draws this as the "what we know" row, its letter chips and
 * the colored guess keyboard, so nobody has to keep it in their head.
 *
 * Pure functions over plain values.
 */

import type { TileColor } from '@two-down/game';
import type { TileState } from '@two-down/ui';

export interface Clue {
  word: string;
  colors: readonly TileColor[];
}

export interface Knowledge {
  /** One entry per letter of the word: the letter, once a hint has put it there. */
  known: (string | null)[];
  /** Letters in the word whose spot isn't pinned yet, A to Z. */
  elsewhere: string[];
  /** Letters ruled out, A to Z. */
  absent: string[];
  /** The best state seen for each letter, for the keyboard. */
  letters: ReadonlyMap<string, TileState>;
}

const RANK: Record<TileState, number> = { absent: 0, present: 1, right: 2 };
const STATE: Record<TileColor, TileState> = { green: 'right', yellow: 'present', grey: 'absent' };

export function knowledge(length: number, clues: readonly Clue[]): Knowledge {
  const known: (string | null)[] = Array.from({ length }, () => null);
  const letters = new Map<string, TileState>();
  for (const { word, colors } of clues) {
    Array.from(word).forEach((letter, i) => {
      const state = STATE[colors[i] ?? 'grey'];
      if (state === 'right' && i < length) known[i] = letter;
      const before = letters.get(letter);
      if (!before || RANK[state] > RANK[before]) letters.set(letter, state);
    });
  }
  const placed = new Set(known.filter((l): l is string => l !== null));
  const sorted = (keep: (letter: string, state: TileState) => boolean) =>
    [...letters]
      .filter(([l, s]) => keep(l, s))
      .map(([l]) => l)
      .sort();
  return {
    known,
    elsewhere: sorted((l, s) => s === 'present' && !placed.has(l)),
    absent: sorted((_, s) => s === 'absent'),
    letters,
  };
}
