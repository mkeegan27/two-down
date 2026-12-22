/**
 * 2 Down rules engine.
 *
 * Pure functions with no dependencies, shared by the server (to referee moves)
 * and the web app (to preview them).
 */

/** Secret words are 7 letters, or 8 on Sundays. */
export const WORD_LENGTHS = [7, 8] as const;
export type WordLength = (typeof WORD_LENGTHS)[number];

/** Each hand is the partner's secret word plus this many decoy letters. */
export const DECOY_COUNT = 4;

/** A hint word needs at least this many letters. */
export const MIN_HINT_LENGTH = 3;

/** Turns the two players share before the game is lost. Provisional until playtesting. */
export const MAX_TURNS = 9;

/** The two seats in a team. Who moves first alternates by day. */
export type Seat = 1 | 2;

export function handSize(wordLength: WordLength): number {
  return wordLength + DECOY_COUNT;
}

export * from './best-hint.ts';
export * from './calendar.ts';
export * from './color.ts';
export * from './game.ts';
export * from './lexicon.ts';
export * from './protocol.ts';
export * from './schedule.ts';
export * from './share.ts';
export * from './stats.ts';
export * from './view.ts';
