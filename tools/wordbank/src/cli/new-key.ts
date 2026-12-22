/**
 * Makes a new puzzle key and reshuffles every puzzle that isn't out yet: once
 * to set up, and again if the key ever leaks. Past puzzles are kept, and
 * practice gets a new pool. Prints no words and never prints the key.
 *
 *   pnpm puzzles:new-key
 *
 * Saves the key on this computer and as the repo's PUZZLE_KEY secret (with the
 * `gh` command). Merge the new puzzle file within 3 days.
 */

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { readBank } from '../bank.ts';
import { practiceWords, type Practice } from '../practice.ts';
import { buildVault, summary, utcToday, type Previous } from '../puzzles.ts';
import type { Schedule } from '../schedule.ts';
import { KEY_PATH, VAULT_PATH, newKey, readVault, writeVault, type Vault } from '../vault.ts';
import { DATA_DIR } from '../words.ts';

/** The last commit that held the puzzles unencrypted, where the first run picks them up. */
const UNENCRYPTED = '285e8ee';

function fromHistory(): { schedule: Schedule; practice: Practice; retired: string[] } {
  const read = (name: string): unknown =>
    JSON.parse(
      execFileSync('git', ['show', `${UNENCRYPTED}:data/${name}`], {
        cwd: DATA_DIR,
        encoding: 'utf8',
      }),
    );
  return {
    schedule: read('schedule.json') as Schedule,
    practice: read('practice.json') as Practice,
    retired: [],
  };
}

const old = existsSync(VAULT_PATH) ? readVault() : fromHistory();
const previous: Previous = {
  schedule: old.schedule,
  retired: [...old.retired, ...practiceWords(old.practice)],
};
/** The bank is only just big enough for a year, so a few seeds in a hundred run out of words. */
function shuffle(tries = 20): Vault {
  try {
    return buildVault({
      bank,
      seed: randomBytes(32).toString('hex'),
      previous,
      today: utcToday(),
    });
  } catch (error) {
    if (tries <= 1) throw error;
    return shuffle(tries - 1);
  }
}

const bank = readBank();
const vault = shuffle();
const key = newKey();
mkdirSync(dirname(KEY_PATH), { recursive: true, mode: 0o700 });
if (existsSync(KEY_PATH)) copyFileSync(KEY_PATH, `${KEY_PATH}.previous`);
writeFileSync(KEY_PATH, key + '\n', { mode: 0o600 });
writeVault(vault, key);
console.log(`Saved ${summary(vault)}, to data/puzzles.enc.json.`);
console.log(`Saved the key to ${KEY_PATH}. Keep a copy in your password manager:`);
console.log(`  pbcopy < ${KEY_PATH}`);

try {
  execFileSync('gh', ['secret', 'set', 'PUZZLE_KEY'], {
    cwd: DATA_DIR,
    input: key,
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  console.log('Saved the key as the PUZZLE_KEY secret on GitHub.');
} catch {
  console.error('\nCould not save the key to GitHub. Sign in with `gh auth login`, then run:');
  console.error(`  gh secret set PUZZLE_KEY < ${KEY_PATH}`);
  process.exitCode = 1;
}
