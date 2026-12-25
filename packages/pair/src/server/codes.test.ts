import { describe, expect, it } from 'vitest';
import {
  APP_CODE_LENGTH,
  CODE_ALPHABET,
  MAX_WRONG_TRIES,
  TRY_WINDOW_MS,
  countWrong,
  mayTry,
  normalizeCode,
  randomCode,
} from './codes';

describe('short join codes', () => {
  it('are four consonants, so they never spell a word', () => {
    expect(CODE_ALPHABET).not.toMatch(/[AEIOU]/);
    const codes = Array.from({ length: 500 }, () => randomCode());
    for (const code of codes) expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXYZ]{4}$/);
    // Spread across the alphabet, not stuck on a few letters.
    expect(new Set(codes.join('')).size).toBe(CODE_ALPHABET.length);
  });

  it('reads what people type', () => {
    expect(normalizeCode('bktr')).toBe('BKTR');
    expect(normalizeCode(' bk-tr ')).toBe('BKTR');
    expect(normalizeCode('BKT')).toBeNull();
    expect(normalizeCode('BKTA')).toBeNull();
    expect(normalizeCode('12345')).toBeNull();
  });

  it('are longer for the Home Screen app, and never taken for one another', () => {
    const code = randomCode(APP_CODE_LENGTH);
    expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXYZ]{6}$/);
    expect(normalizeCode(code.toLowerCase(), APP_CODE_LENGTH)).toBe(code);
    expect(normalizeCode(code)).toBeNull();
    expect(normalizeCode('BKTR', APP_CODE_LENGTH)).toBeNull();
  });

  it('gives an address a handful of wrong tries per window', () => {
    let count = undefined as ReturnType<typeof countWrong> | undefined;
    for (let i = 0; i < MAX_WRONG_TRIES; i++) {
      expect(mayTry(count, 1000)).toBe(true);
      count = countWrong(count, 1000);
    }
    expect(mayTry(count, 1000)).toBe(false);
    expect(mayTry(count, 1000 + TRY_WINDOW_MS)).toBe(true);
    expect(countWrong(count, 1000 + TRY_WINDOW_MS)).toEqual({
      wrong: 1,
      windowStart: 1000 + TRY_WINDOW_MS,
    });
  });
});
