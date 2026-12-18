/**
 * Builds `data/dictionary.txt`, the play dictionary: ENABLE minus the blocklist.
 *
 * ENABLE is public domain, about 173,000 words. The download is pinned by its
 * SHA-256, so a changed upstream file fails loudly instead of changing the game.
 *
 *   pnpm wordbank:dictionary
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dataPath } from './words.ts';

const ENABLE_URL = 'https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt';
const ENABLE_SHA256 = '3f16130220645692ed49c7134e24a18504c2ca55b3c012f7290e3e77c63b1a89';

const res = await fetch(ENABLE_URL);
if (!res.ok) throw new Error(`Couldn't download ENABLE: HTTP ${res.status}`);
const raw = Buffer.from(await res.arrayBuffer());
const sha = createHash('sha256').update(raw).digest('hex');
if (sha !== ENABLE_SHA256)
  throw new Error(`ENABLE changed upstream (sha256 ${sha}). Review it first.`);

const blocked = new Set(
  readFileSync(new URL('../blocklist.txt', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#')),
);

const words = raw
  .toString('utf8')
  .split(/\r?\n/)
  .map((w) => w.trim())
  .filter((w) => /^[a-z]+$/.test(w) && !blocked.has(w))
  .sort();

writeFileSync(dataPath('dictionary.txt'), words.join('\n') + '\n');
console.log(`dictionary.txt: ${words.length} words (${blocked.size} blocked)`);
