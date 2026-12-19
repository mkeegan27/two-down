/**
 * Adds practice puzzles to `data/practice.json`, up to the pool's size, from
 * bank words the daily schedule doesn't use. Never changes or removes a
 * practice puzzle that's already there. Run it after `pnpm puzzles:schedule`.
 *
 *   pnpm puzzles:practice
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readBank } from '../bank.ts';
import { buildPractice, checkPractice, serializePractice, type Practice } from '../practice.ts';
import type { Schedule } from '../schedule.ts';
import { dataPath } from '../words.ts';

const path = dataPath('practice.json');
const previous = existsSync(path)
  ? (JSON.parse(readFileSync(path, 'utf8')) as Practice)
  : undefined;
const schedule = JSON.parse(readFileSync(dataPath('schedule.json'), 'utf8')) as Schedule;
const bank = readBank();

const practice = buildPractice({ bank, schedule, ...(previous && { previous }) });
const problems = checkPractice(practice, bank, schedule);
if (problems.length) throw new Error(problems.join('\n'));

writeFileSync(path, serializePractice(practice));
const added = practice.puzzles.length - (previous?.puzzles.length ?? 0);
console.log(`practice.json: ${practice.puzzles.length} puzzles (${added} new)`);
