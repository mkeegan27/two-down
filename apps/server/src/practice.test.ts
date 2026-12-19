import { describe, expect, it } from 'vitest';
import {
  formatKey,
  keyRequest,
  keyStatus,
  newKey,
  newKeyId,
  newKeySecret,
  newUnlockToken,
  parseKey,
  parseKeyId,
  parseUnlockToken,
  pickPuzzle,
  revokeKey,
  summarizeKey,
  useKey,
} from './practice.ts';

const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 19, 12);
const key = newKey({
  id: 'abcdefgh',
  secretHash: 'f'.repeat(64),
  label: 'family',
  hours: 24,
  phones: 2,
  now,
});

describe('practice keys', () => {
  it('round-trips the key in a practice link', () => {
    const id = newKeyId();
    const secret = newKeySecret();
    expect(parseKey(formatKey(id, secret))).toEqual({ id, secret });
    expect(parseKeyId(id)).toBe(id);
  });

  it('refuses keys that are malformed', () => {
    expect(parseKey('nope')).toBeNull();
    expect(parseKey('abc.def')).toBeNull();
    expect(parseKey(`abcdefgh.${'x'.repeat(16)}.more`)).toBeNull();
    expect(parseKey(42)).toBeNull();
    expect(parseKeyId('../keys')).toBeNull();
  });

  it('reads an unlock token only in its own shape', () => {
    const token = newUnlockToken();
    expect(parseUnlockToken(token)).toBe(token);
    expect(parseUnlockToken('short')).toBeNull();
    expect(parseUnlockToken(undefined)).toBeNull();
  });

  it('defaults a key to a day and one phone, and refuses silly asks', () => {
    expect(keyRequest({})).toEqual({ label: '', hours: 24, phones: 1 });
    expect(keyRequest({ label: ' family chat ', hours: 2, phones: 15 })).toEqual({
      label: 'family chat',
      hours: 2,
      phones: 15,
    });
    expect(keyRequest({ hours: 0 })).toBeNull();
    expect(keyRequest({ hours: 24 * 31 })).toBeNull();
    expect(keyRequest({ phones: 0 })).toBeNull();
    expect(keyRequest({ phones: 1.5 })).toBeNull();
    expect(keyRequest({ phones: '3' })).toBeNull();
  });

  it('counts phones up to the cap, then turns the next one away', () => {
    const one = useKey(key, now);
    if (typeof one === 'string') throw new Error(one);
    const two = useKey(one, now);
    if (typeof two === 'string') throw new Error(two);
    expect(two.phones).toBe(2);
    expect(useKey(two, now)).toBe('full');
    expect(keyStatus(two, now)).toBe('full');
  });

  it('stops working when it expires', () => {
    expect(keyStatus(key, now + 23 * HOUR)).toBe('open');
    expect(useKey(key, now + 24 * HOUR)).toBe('expired');
  });

  it('stops working once revoked, for good', () => {
    const revoked = revokeKey(key, now + HOUR);
    expect(useKey(revoked, now + HOUR)).toBe('revoked');
    expect(revokeKey(revoked, now + 2 * HOUR).revokedAt).toBe(now + HOUR);
  });

  it('lists a key without its secret', () => {
    expect(summarizeKey(key, now)).not.toHaveProperty('secretHash');
    expect(summarizeKey(key, now).status).toBe('open');
  });
});

describe('picking a practice puzzle', () => {
  it('takes the next puzzle in the pool', () => {
    expect(pickPuzzle([], 3, 10)).toEqual({ index: 3, played: [3] });
  });

  it('skips puzzles this phone has played', () => {
    expect(pickPuzzle([3, 4], 3, 10)).toEqual({ index: 5, played: [3, 4, 5] });
  });

  it('wraps round the pool', () => {
    expect(pickPuzzle([9], 9, 10).index).toBe(0);
  });

  it('starts over once every puzzle has been played', () => {
    expect(pickPuzzle([0, 1, 2], 1, 3)).toEqual({ index: 1, played: [1] });
  });

  it('ignores played puzzles that are no longer in the pool', () => {
    expect(pickPuzzle([7, 8], 0, 3)).toEqual({ index: 0, played: [0] });
  });
});
