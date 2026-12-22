/**
 * Swaps the real puzzles in for the samples, so the live site's deploy bundles
 * them into the Worker. Fails, and so stops the deploy, if the key is wrong or
 * the puzzles don't pass their checks. Its output lands in public logs, so it
 * never prints a word.
 *
 *   pnpm puzzles:unlock
 */

import { writeFileSync } from 'node:fs';
import { daysBetween } from '@two-down/game';
import { readBank } from '../bank.ts';
import { checkVault, summary, utcToday } from '../puzzles.ts';
import { readVault } from '../vault.ts';
import { dataPath } from '../words.ts';

if (!process.env.CI) {
  throw new Error('Only for the deploy: here it would leave every answer in data/puzzles.json.');
}

const vault = readVault();
const problems = checkVault(vault, readBank(), utcToday());
if (problems.length) {
  throw new Error(
    `The puzzles failed ${problems.length} checks. Run pnpm puzzles:build to see why.`,
  );
}
const last = vault.schedule.puzzles.at(-1)?.date ?? vault.schedule.start;
if (daysBetween(utcToday(), last) < 1) throw new Error('The schedule has run out.');

const { schedule, practice, extra = { puzzles: [] } } = vault;
writeFileSync(dataPath('puzzles.json'), JSON.stringify({ schedule, practice, extra }) + '\n');
console.log(`Unlocked ${summary(vault)}.`);
