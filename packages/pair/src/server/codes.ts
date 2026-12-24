/**
 * Short join codes: four letters a partner can type when you're side by
 * side, instead of opening a link. A code points at the team's open join
 * link, so joining by code is joining by link, and the link's rules (one
 * use, one seat) still hold.
 *
 * Four letters from 21 consonants (Y included) give 194,481 codes, and with
 * no vowels a code never spells a word. A code lasts 10 minutes, and a phone
 * gets a handful of wrong tries before it has to wait, so guessing a
 * stranger's code isn't practical.
 *
 * An app code is the same idea for one player: it puts their teams in their
 * iPhone's Home Screen app too. It opens games that are already going, so it
 * has six letters (85 million codes) and works once.
 *
 * Pure functions; the JoinCodes Durable Object stores the codes.
 */

import type { Seat } from '../seat.ts';

export const CODE_LENGTH = 4;
export const APP_CODE_LENGTH = 6;
export const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXYZ';
export const CODE_TTL_MS = 10 * 60 * 1000;

/** Wrong tries one address gets in a window before it has to wait. */
export const MAX_WRONG_TRIES = 10;
export const TRY_WINDOW_MS = 10 * 60 * 1000;

/** A random code, from an unbiased pick of each letter. */
export function randomCode(length = CODE_LENGTH): string {
  const letters: string[] = [];
  // 252 is the largest multiple of 21 under 256, so every letter is equally likely.
  while (letters.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(8))) {
      if (byte < 252 && letters.length < length) {
        letters.push(CODE_ALPHABET[byte % CODE_ALPHABET.length] ?? '');
      }
    }
  }
  return letters.join('');
}

/** A typed code, tidied: uppercase, spaces and dashes dropped. Null if it can't be one. */
export function normalizeCode(raw: string, length = CODE_LENGTH): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== length) return null;
  return Array.from(code).every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

export interface CodeTarget {
  teamId: string;
  /** The join link's secret. */
  secret: string;
  expiresAt: number;
}

/** A seat as the server knows it: by its token's hash, never the token. */
export interface HeldSeat {
  teamId: string;
  seat: Seat;
  tokenHash: string;
}

export interface AppCodeTarget {
  seats: HeldSeat[];
  expiresAt: number;
}

export interface TryCount {
  wrong: number;
  windowStart: number;
}

/** Whether an address may try a code now. */
export function mayTry(count: TryCount | undefined, now: number): boolean {
  return !count || now - count.windowStart >= TRY_WINDOW_MS || count.wrong < MAX_WRONG_TRIES;
}

/** The count after one more wrong try. */
export function countWrong(count: TryCount | undefined, now: number): TryCount {
  if (!count || now - count.windowStart >= TRY_WINDOW_MS) return { wrong: 1, windowStart: now };
  return { wrong: count.wrong + 1, windowStart: count.windowStart };
}
