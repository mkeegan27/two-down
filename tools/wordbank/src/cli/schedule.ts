/**
 * Rebuilds `data/schedule.json`: a year of puzzles from the schedule's start
 * (the first test day before launch, launch day after). After launch, puzzles
 * up to tomorrow are kept as they are, so no one's game changes under them.
 *
 *   pnpm puzzles:schedule
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { LAUNCH_DATE, addDays, scheduleStart } from '@two-down/game';
import { readBank } from '../bank.ts';
import { practiceWords, type Practice } from '../practice.ts';
import { buildSchedule, checkSchedule, serializeSchedule, type Schedule } from '../schedule.ts';
import { dataPath } from '../words.ts';

const DAYS = 366;
const path = dataPath('schedule.json');
const previous = existsSync(path)
  ? (JSON.parse(readFileSync(path, 'utf8')) as Schedule)
  : undefined;
const utcToday = new Date().toISOString().slice(0, 10);
const bank = readBank();
// Practice words are set aside for good: the schedule never takes one.
const practicePath = dataPath('practice.json');
const reserved = practiceWords(
  existsSync(practicePath)
    ? (JSON.parse(readFileSync(practicePath, 'utf8')) as Practice)
    : undefined,
);

const schedule = buildSchedule({
  bank,
  start: scheduleStart(),
  days: DAYS,
  launched: LAUNCH_DATE !== null,
  // Somewhere it's already tomorrow, so tomorrow is frozen too.
  frozenThrough: addDays(utcToday, 1),
  reserved,
  ...(previous && { previous }),
});

const problems = checkSchedule(schedule, bank, reserved);
if (problems.length) throw new Error(problems.join('\n'));

writeFileSync(path, serializeSchedule(schedule));
const last = schedule.puzzles.at(-1)?.date ?? schedule.start;
console.log(`schedule.json: ${schedule.puzzles.length} puzzles, ${schedule.start} to ${last}`);
