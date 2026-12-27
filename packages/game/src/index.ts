/**
 * 2 Down rules engine.
 *
 * Pure functions with no dependencies, shared by the server (to referee moves)
 * and the web app (to preview them).
 */

/** Secret words are 7 letters, 8 on Sundays, or 6 in extra games. */
export const WORD_LENGTHS = [6, 7, 8] as const;

/** How many letters each word has in an extra game. */
export const EXTRA_LENGTH = 6;

/** How many extra games a pair can play. */
export const FREE_EXTRAS = 5;
export type WordLength = (typeof WORD_LENGTHS)[number];

/** Each hand is the partner's secret word plus this many decoy letters. */
export const DECOY_COUNT = 4;

/** A hint word needs at least this many letters. */
export const MIN_HINT_LENGTH = 3;

/** Turns the two players share, and aim to solve within. The app lets a pair play on past it. */
export const MAX_TURNS = 9;

export function handSize(wordLength: WordLength): number {
  return wordLength + DECOY_COUNT;
}

// Seats and dates come from the shared pair-play code; games and screens read them from here.
export * from '@two-down/pair';
export * from './best-hint.ts';
export * from './bot.ts';
export * from './calendar.ts';
export * from './color.ts';
export * from './down-to-one.ts';
export * from './game.ts';
export * from './lexicon.ts';
export * from './protocol.ts';
export * from './schedule.ts';
export * from './share.ts';
export * from './stats.ts';
export * from './view.ts';
