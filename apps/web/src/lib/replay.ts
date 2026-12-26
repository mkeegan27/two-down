/**
 * The game How to play goes over: DOLPHIN / HARVEST, one hint each way, then
 * both words solved. You are the one with HARVEST, across from Sam.
 */

import { colorWord, DECOY_COUNT, MAX_TURNS } from '@two-down/game';
import { describeRow, upper } from './describe';

const SAMS_WORD = 'dolphin';
const YOUR_WORD = 'harvest';
/** Each rack reads as the other's word, then the decoys, so it's plain whose word it can spell. */
export const SAMS_HAND = 'harvestounc';
export const YOUR_HAND = 'dolphinears';

export const HAND_SIZE = YOUR_HAND.length;

const played = (word: string, secret: string, hand: string) => {
  const colors = colorWord(word, secret);
  return {
    word,
    colors,
    /** The spot on the rack each letter leaves from. */
    slots: Array.from(word, (letter) => hand.indexOf(letter)),
    said: describeRow(word, colors),
  };
};

export type PlayedHint = ReturnType<typeof played>;

const TO_YOU = played('stove', YOUR_WORD, SAMS_HAND);
const TO_SAM = played('hold', SAMS_WORD, YOUR_HAND);

const known = (word: string, { colors }: PlayedHint) =>
  Array.from(word, (letter, i) => (colors[i] === 'green' ? letter : null));

/** One player's side of the table at one step. */
export interface Side {
  word: string;
  /** Each letter of their word the hints or a guess have shown. */
  known: readonly (string | null)[];
  hint?: PlayedHint;
  /** What moves as the step opens: their hint arriving, or their word being guessed. */
  now?: 'hint' | 'guess';
}

export interface Step {
  title: string;
  text: string;
  /** What the picture shows, for anyone who can't see it. */
  said?: string;
  sam: Side;
  you: Side;
  /** Whose side of the table it's seen from: yours, unless it says. */
  seenBy?: 'sam';
  /** Whose letters are set down as the step opens. */
  deals?: 'both' | 'sam';
}

const unknown = (word: string) => Array.from(word, () => null);
const view = (word: string, hand: string) =>
  `The word is ${upper(word)}. The letters are ${Array.from(upper(hand)).join(', ')}.`;
const youAtFirst: Side = { word: YOUR_WORD, known: unknown(YOUR_WORD) };
const samAtFirst: Side = { word: SAMS_WORD, known: unknown(SAMS_WORD) };
const youHinted: Side = { word: YOUR_WORD, known: known(YOUR_WORD, TO_YOU), hint: TO_YOU };
const samHinted: Side = { word: SAMS_WORD, known: known(SAMS_WORD, TO_SAM), hint: TO_SAM };

export const STEPS: readonly Step[] = [
  {
    title: 'What you see',
    text: `Sam’s secret word, and the letters to spell it. ${
      ['None', 'One', 'Two', 'Three', 'Four', 'Five'][DECOY_COUNT] ?? DECOY_COUNT
    } are decoys.`,
    said: view(SAMS_WORD, YOUR_HAND),
    sam: samAtFirst,
    you: youAtFirst,
    deals: 'both',
  },
  {
    title: 'What Sam sees',
    text: 'Your secret word and its letters. So you trade hints.',
    said: view(YOUR_WORD, SAMS_HAND),
    sam: samAtFirst,
    you: youAtFirst,
    seenBy: 'sam',
    deals: 'sam',
  },
  {
    title: 'Sam spells you a hint',
    text: 'Teal is in the right spot. Orange goes somewhere else. Grey isn’t in your word.',
    said: TO_YOU.said,
    sam: samAtFirst,
    you: { ...youHinted, now: 'hint' },
  },
  {
    title: 'You spell one back',
    text: 'Any real word from your letters. It lights up Sam’s word the same way.',
    said: TO_SAM.said,
    sam: { ...samHinted, now: 'hint' },
    you: youHinted,
  },
  {
    title: `Solve both words in ${MAX_TURNS} turns`,
    text: 'Know your word? Use your turn to guess it.',
    said: 'You guess HARVEST, and Sam guesses DOLPHIN.',
    sam: { ...samHinted, known: Array.from(SAMS_WORD), now: 'guess' },
    you: { ...youHinted, known: Array.from(YOUR_WORD), now: 'guess' },
  },
];
