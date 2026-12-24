/**
 * Hint golf: you see a word and the tiles a partner would hold, and look for
 * the shortest hint that could only mean that word. The score is the hint's
 * length. Par is the shortest everyday word that works, so a rarer one can
 * beat it.
 *
 * `data/golf.json` holds the words, and `tools/wordbank/src/golf.ts` picks them.
 */

import { colorWord, type TileColor } from '@two-down/game';
import data from '../../../../../data/golf.json';

export interface Hole {
  /** From 1, and part of the address. */
  number: number;
  word: string;
  decoys: string;
  par: number;
  /** Every hint people know that makes par. */
  best: readonly string[];
}

export interface Attempt {
  word: string;
  colors: TileColor[];
  /** The other everyday words the colors fit, most familiar first. */
  others: readonly string[];
}

export const HOLES: readonly Hole[] = data.holes.map((hole, i) => ({ number: i + 1, ...hole }));

/** Plays `hint` on a hole: its colors, and which words they'd leave a partner wondering about. */
export function attempt({ word }: Hole, hint: string): Attempt {
  const colors = colorWord(hint, word);
  const seen = colors.join();
  const others = data.everyday.filter((w) => w !== word && colorWord(hint, w).join() === seen);
  return { word: hint, colors, others };
}

/** Whether the hint could only mean the word. */
export const isIn = ({ others }: Attempt) => others.length === 0;

/** The shortest hint so far that works. */
export function bestOf(attempts: readonly Attempt[]): Attempt | undefined {
  return attempts
    .filter(isIn)
    .reduce<Attempt | undefined>(
      (best, a) => (best && best.word.length <= a.word.length ? best : a),
      undefined,
    );
}

/** "Par", "1 under par" or "2 over par". */
export function scoreName(letters: number, par: number): string {
  if (letters === par) return 'Par';
  return letters < par ? `${par - letters} under par` : `${letters - par} over par`;
}

/** What an address asks for: a hole to play, or a friend's hint to guess from. */
export function readAddress(pathname: string): { hole: Hole; hint: string | null } | null {
  const [, , , number = '1', hint = ''] = pathname.split('/');
  const hole = HOLES[Number(number) - 1];
  if (!hole) return null;
  if (!hint) return { hole, hint: null };
  // A link can be edited: only a hint this hole's tiles can spell will do.
  const left = Array.from(hole.word + hole.decoys);
  const spelled = Array.from(hint).every((letter) => {
    const i = left.indexOf(letter);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
  return spelled && hint.length >= 3 && !hint.includes(hole.word) ? { hole, hint } : null;
}

export const holeAddress = ({ number }: Hole) => `/lab/golf/${number}`;
export const hintAddress = (hole: Hole, hint: string) => `${holeAddress(hole)}/${hint}`;
export const nextHole = ({ number }: Hole): Hole | undefined => HOLES[number];
