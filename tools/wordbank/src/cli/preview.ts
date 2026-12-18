/**
 * Prints a month of the schedule for review, spoilers and all.
 *
 *   pnpm puzzles:preview 2027-03
 *
 * To drop a word, add it to `vetoed` in data/review.json, then run
 * `pnpm bank:build` and `pnpm puzzles:schedule`.
 */

import { readFileSync } from 'node:fs';
import { puzzleLabel, weekday } from '@two-down/game';
import { readBank } from '../bank.ts';
import { rankDifficulty, type Schedule } from '../schedule.ts';
import { dataPath } from '../words.ts';

const month = process.argv[2] ?? new Date().toISOString().slice(0, 7);
if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Give a month as YYYY-MM, e.g. 2027-03');

const schedule = JSON.parse(readFileSync(dataPath('schedule.json'), 'utf8')) as Schedule;
const difficulty = rankDifficulty(readBank());
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const rows = schedule.puzzles.filter((p) => p.date.startsWith(month));
if (rows.length === 0) console.log(`No puzzles scheduled in ${month}.`);
for (const { date, words } of rows) {
  const cells = words.map(({ word, decoys }) => {
    const d = Math.round((difficulty.get(word) ?? 0) * 100);
    return `${word.toUpperCase().padEnd(8)} +${decoys.toUpperCase()} ${String(d).padStart(3)}`;
  });
  const label = (puzzleLabel(date) ?? '').padEnd(15);
  console.log(`${date} ${DAY[weekday(date)]}  ${label} ${cells.join('   ')}`);
}
console.log(
  '\nEach word: secret, its decoys, difficulty 0 (easiest) to 100 (hardest) for its length.',
);
