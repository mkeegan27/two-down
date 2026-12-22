/**
 * The encrypted puzzle file, `data/puzzles.enc.json`: every daily, practice
 * and extra puzzle, and the private seed that ordered them. The repo is public; the key
 * isn't. It lives in the `PUZZLE_KEY` repository secret, which only the live
 * site's deploy reads, and in a file on the computer that made it.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Practice } from './practice.ts';
import type { Schedule } from './schedule.ts';
import { dataPath } from './words.ts';

export interface Vault {
  seed: string;
  /** Every daily puzzle from the first test day on, past ones included. */
  schedule: Schedule;
  practice: Practice;
  /** Extra games. Missing from a file saved before there were any. */
  extra?: Practice;
  /** Words from practice pools since replaced: never used again. */
  retired: string[];
}

export const VAULT_PATH = dataPath('puzzles.enc.json');
/** Outside the repo, so it can't be committed. */
export const KEY_PATH = join(homedir(), '.config', 'two-down', 'puzzle-key');

const CIPHER = 'aes-256-gcm';

export const newKey = () => randomBytes(32).toString('base64');

function keyBytes(key: string): Buffer {
  const bytes = Buffer.from(key.trim(), 'base64');
  if (bytes.length !== 32) throw new Error('The puzzle key should be 32 bytes in base64.');
  return bytes;
}

/** The encrypted file's text. Authenticated, so a changed file fails to open. */
export function seal(vault: Vault, key: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(CIPHER, keyBytes(key), iv);
  const data = Buffer.concat([cipher.update(gzipSync(JSON.stringify(vault))), cipher.final()]);
  const file = {
    version: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
  return JSON.stringify(file, null, 2) + '\n';
}

export function open(text: string, key: string): Vault {
  const file = JSON.parse(text) as { version: number; iv: string; tag: string; data: string };
  if (file.version !== 1) throw new Error('Unknown puzzle file version.');
  const decipher = createDecipheriv(CIPHER, keyBytes(key), Buffer.from(file.iv, 'base64'), {
    authTagLength: 16,
  });
  decipher.setAuthTag(Buffer.from(file.tag, 'base64'));
  let plain: Buffer;
  try {
    plain = Buffer.concat([decipher.update(Buffer.from(file.data, 'base64')), decipher.final()]);
  } catch {
    throw new Error('This key does not open data/puzzles.enc.json.');
  }
  return JSON.parse(gunzipSync(plain).toString('utf8')) as Vault;
}

export function readKey(): string {
  if (process.env.PUZZLE_KEY) return process.env.PUZZLE_KEY;
  if (existsSync(KEY_PATH)) return readFileSync(KEY_PATH, 'utf8');
  throw new Error(`No puzzle key: set PUZZLE_KEY, or save it to ${KEY_PATH}.`);
}

export const readVault = (): Vault => open(readFileSync(VAULT_PATH, 'utf8'), readKey());
export const writeVault = (vault: Vault, key: string) => {
  writeFileSync(VAULT_PATH, seal(vault, key));
};
