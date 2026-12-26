/**
 * The tune a game ends on. Every letter has its own wooden note, always the
 * same one, so a word is a short melody and two words are a tune. The first
 * player's word goes first and the second player's answers it, over four
 * chords picked to suit them, and it ends on a chord of its own.
 *
 * Nothing is random, so both phones play the same tune with nothing sent
 * between them. And since a note comes from its letter alone, hearing one
 * during play says nothing the tiles don't already show.
 */

import type { Seat } from '@two-down/game';

/**
 * Which letters play each note, as MIDI numbers. The notes are from one
 * pentatonic scale, where any two sound fine together. The letters are spread
 * so that ones often side by side in English are close, which makes most
 * words easy to hum.
 */
const LETTERS: Readonly<Record<number, string>> = {
  67: 'u',
  69: 'oqy',
  72: 'cpt',
  74: 'fhmr',
  76: 'bkswx',
  79: 'ai',
  81: 'e',
  84: 'djl',
  86: 'nv',
  88: 'gz',
};

const NOTES = new Map(
  Object.entries(LETTERS).flatMap(([note, letters]) =>
    Array.from(letters, (letter) => [letter, Number(note)] as const),
  ),
);

/** The note a letter plays, whatever word it's in. */
export function noteOf(letter: string): number {
  return NOTES.get(letter.toLowerCase()) ?? 79;
}

export interface Note {
  /** A MIDI number: 60 is middle C, and each step is a semitone. */
  midi: number;
  /** When it's struck, in ms from the first note. */
  at: number;
  /** How hard, from 0 to 1. */
  strength: number;
}

export interface Tune {
  /** One note for each letter of each player's word, in order. */
  words: Record<Seat, readonly Note[]>;
  /** The low notes under them. */
  bass: readonly Note[];
  /** The chord the two words meet on. */
  chord: readonly Note[];
  /** When that chord comes, in ms from the first note. */
  end: number;
}

/** Half a beat. Each word gets eight. */
const STEP_MS = 145;
const STEPS = 8;
/** Every other note comes a touch late, so it swings. */
const SWING_MS = 17;
/** The last chord takes a breath first. */
const BREATH_MS = 90;

/** Each chord's notes, lowest first, as steps above C. */
const CHORDS = {
  C: [0, 4, 7],
  Em: [4, 7, 11],
  F: [5, 9, 0],
  G: [7, 11, 2],
  Am: [9, 0, 4],
} as const;
type Chord = keyof typeof CHORDS;

/** The ways the low notes can go: a chord for each half of each word, on the way home to C. */
const ROADS: readonly (readonly Chord[])[] = [
  ['C', 'Am', 'F', 'G'],
  ['C', 'F', 'Am', 'G'],
  ['C', 'Em', 'F', 'G'],
  ['Am', 'F', 'C', 'G'],
  ['Am', 'Em', 'F', 'G'],
  ['F', 'C', 'Am', 'G'],
  ['C', 'G', 'Am', 'F'],
];

const LAST_CHORD = [36, 48, 60, 64, 67, 72, 76, 84];

/** The step each letter is played on. A word with steps to spare rests before its last few letters. */
function stepsOf(word: string): number[] {
  const letters = Array.from(word);
  const rest = letters.reduce((sum, l) => sum + l.charCodeAt(0), 0) % 3;
  const spare = letters.length < STEPS ? 1 : 0;
  return letters.map((_, i) => i + (i >= 3 + rest ? spare : 0));
}

export function composeTune(words: Record<Seat, string>): Tune {
  const line = ([1, 2] as const).flatMap((seat) => {
    const steps = stepsOf(words[seat].toLowerCase());
    return Array.from(words[seat], (letter, i) => ({
      seat,
      midi: noteOf(letter),
      step: (steps[i] ?? i) + (seat - 1) * STEPS,
    }));
  });
  // How many notes on the beat are also in the chord under them.
  const fit = (road: readonly Chord[]) =>
    line.filter(({ midi, step }) => {
      const chord = road[Math.floor(step / 4)];
      return step % 2 === 0 && chord && CHORDS[chord].some((c) => c === midi % 12);
    }).length;
  const road = ROADS.reduce((best, next) => (fit(next) > fit(best) ? next : best));
  const notes = (seat: Seat): Note[] =>
    line
      .filter((n) => n.seat === seat)
      .map(({ midi, step }) => ({
        midi,
        at: step * STEP_MS + (step % 2) * SWING_MS,
        strength: step % 2 ? 0.25 : 0.34,
      }));
  const end = 2 * STEPS * STEP_MS + BREATH_MS;
  return {
    words: { 1: notes(1), 2: notes(2) },
    bass: road.flatMap((name, k) => {
      const [root] = CHORDS[name];
      const low = root > 7 ? 36 + root : 48 + root;
      return [
        { midi: low, at: k * 4 * STEP_MS, strength: 0.3 },
        { midi: low + 7, at: (k * 4 + 2) * STEP_MS, strength: 0.15 },
      ];
    }),
    // Struck from the bottom up, close enough together to be one chord.
    chord: LAST_CHORD.map((midi, i) => ({ midi, at: end + i * 14, strength: i < 2 ? 0.3 : 0.2 })),
    end,
  };
}
