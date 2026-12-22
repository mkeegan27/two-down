/**
 * Practice mode: extra games beyond the daily, for whoever the admin gives a
 * practice link. Nothing in the app mentions it until a phone is unlocked.
 *
 * - A practice key is a secret link (`/practice?key=<id>.<secret>`) with an
 *   expiry and a cap on how many phones it may unlock. Revoking it stops it
 *   early. Keys are made with `pnpm practice:key` (tools/practice-key.ts).
 * - Opening the link unlocks the phone for good: a random token in an
 *   httpOnly cookie, its hash kept by the Practice object. A forwarded link
 *   does nothing once the key has expired, been revoked, or hit its cap.
 * - An unlocked phone starts practice games. Each is a two-seat team of its
 *   own, with the usual one-use join link, so the partner needn't be unlocked
 *   and a forwarded invite can't let a third person in.
 * - Practice puzzles come from `data/puzzles.json`, a pool the daily schedule
 *   never draws from. Each new game takes the next puzzle in the pool that
 *   the starting phone hasn't played.
 *
 * Pure functions over the records the Practice Durable Object stores.
 */

import { randomToken } from '@two-down/pair/server';

export interface KeyRecord {
  id: string;
  /** The admin's own note, e.g. "family chat". Never shown to players. */
  label: string;
  /** SHA-256 of the key's secret. The secret itself is only ever in the link. */
  secretHash: string;
  createdAt: number;
  expiresAt: number;
  /** The most phones this key may unlock. */
  maxPhones: number;
  /** How many phones it has unlocked so far. */
  phones: number;
  revokedAt: number | null;
}

export interface PhoneRecord {
  unlockedAt: number;
  /** The key that unlocked it. */
  keyId: string;
  /** Practice puzzles this phone has started, by index into the pool. */
  played: number[];
}

/** What a key list shows the admin. No secrets. */
export interface KeySummary {
  id: string;
  label: string;
  createdAt: number;
  expiresAt: number;
  maxPhones: number;
  phones: number;
  status: KeyStatus;
}

export type KeyStatus = 'open' | 'expired' | 'full' | 'revoked';

export const UNLOCK_COOKIE = 'practice';
export const MAX_KEY_HOURS = 24 * 30;
export const MAX_KEY_PHONES = 100;
const MAX_LABEL_LENGTH = 40;

const KEY_ID = /^[A-Za-z0-9_-]{8}$/;
const KEY_SECRET = /^[A-Za-z0-9_-]{16,64}$/;
const UNLOCK_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A new key's id: short, for listing and revoking. */
export const newKeyId = () => randomToken(6);
/** A new key's secret: 128 random bits. */
export const newKeySecret = () => randomToken(16);
/** A new phone's unlock token: 256 random bits. */
export const newUnlockToken = () => randomToken(32);

/** The `key` in a practice link: `id.secret`. */
export function formatKey(id: string, secret: string): string {
  return `${id}.${secret}`;
}

export function parseKey(raw: unknown): { id: string; secret: string } | null {
  if (typeof raw !== 'string') return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [id = '', secret = ''] = parts;
  return KEY_ID.test(id) && KEY_SECRET.test(secret) ? { id, secret } : null;
}

export function parseKeyId(raw: string): string | null {
  return KEY_ID.test(raw) ? raw : null;
}

export function parseUnlockToken(raw: string | undefined): string | null {
  return raw !== undefined && UNLOCK_TOKEN.test(raw) ? raw : null;
}

/** What a request to make a key asked for, tidied, or null if it doesn't make sense. */
export function keyRequest(
  body: Record<string, unknown> | null,
): { label: string; hours: number; phones: number } | null {
  const hours = body?.hours ?? 24;
  const phones = body?.phones ?? 1;
  const label = typeof body?.label === 'string' ? body.label.trim().slice(0, MAX_LABEL_LENGTH) : '';
  if (typeof hours !== 'number' || !(hours > 0 && hours <= MAX_KEY_HOURS)) return null;
  if (typeof phones !== 'number' || !Number.isInteger(phones)) return null;
  if (phones < 1 || phones > MAX_KEY_PHONES) return null;
  return { label, hours, phones };
}

export function newKey(options: {
  id: string;
  secretHash: string;
  label: string;
  hours: number;
  phones: number;
  now: number;
}): KeyRecord {
  return {
    id: options.id,
    label: options.label,
    secretHash: options.secretHash,
    createdAt: options.now,
    expiresAt: options.now + Math.round(options.hours * 60 * 60 * 1000),
    maxPhones: options.phones,
    phones: 0,
    revokedAt: null,
  };
}

export function keyStatus(key: KeyRecord, now: number): KeyStatus {
  if (key.revokedAt !== null) return 'revoked';
  if (key.expiresAt <= now) return 'expired';
  if (key.phones >= key.maxPhones) return 'full';
  return 'open';
}

export function summarizeKey(key: KeyRecord, now: number): KeySummary {
  const { id, label, createdAt, expiresAt, maxPhones, phones } = key;
  return { id, label, createdAt, expiresAt, maxPhones, phones, status: keyStatus(key, now) };
}

export function revokeKey(key: KeyRecord, now: number): KeyRecord {
  return key.revokedAt === null ? { ...key, revokedAt: now } : key;
}

/** The key with one more phone counted, or why it can't take one. */
export function useKey(key: KeyRecord, now: number): KeyRecord | Exclude<KeyStatus, 'open'> {
  const status = keyStatus(key, now);
  return status === 'open' ? { ...key, phones: key.phones + 1 } : status;
}

/**
 * The puzzle a phone's next practice game gets: the first one from `next`
 * on, round the pool, that the phone hasn't started. Once it has started
 * them all, it goes round again. Returns the puzzle and the phone's new list.
 */
export function pickPuzzle(
  played: readonly number[],
  next: number,
  size: number,
): { index: number; played: number[] } {
  const seen = new Set(played.filter((i) => i >= 0 && i < size));
  const fresh = seen.size >= size ? new Set<number>() : seen;
  for (let step = 0; step < size; step++) {
    const index = (((next + step) % size) + size) % size;
    if (!fresh.has(index)) return { index, played: [...fresh, index] };
  }
  return { index: 0, played: [0] };
}
