/**
 * Rebuilds the encrypted puzzles after a change to the bank or the launch
 * date. Past puzzles, the next few days and the practice pool are kept; the
 * rest of the schedule is built again, and practice is topped up. Needs the
 * puzzle key. Merge the result within 3 days (see KEPT_DAYS in puzzles.ts).
 *
 *   pnpm puzzles:build
 */

import { readBank } from '../bank.ts';
import { buildVault, summary, utcToday } from '../puzzles.ts';
import { readKey, readVault, writeVault } from '../vault.ts';

const previous = readVault();
const vault = buildVault({
  bank: readBank(),
  seed: previous.seed,
  previous,
  today: utcToday(),
});
writeVault(vault, readKey());
console.log(`Saved ${summary(vault)}.`);
