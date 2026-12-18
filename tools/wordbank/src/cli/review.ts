/**
 * Steps through bank words nobody has reviewed yet, one at a time.
 *
 *   pnpm bank:review        7- and 8-letter words
 *   pnpm bank:review 8      only 8-letter words
 *
 * Keys: a approve, v veto, s skip, q quit. Each answer is saved to
 * data/review.json right away. Afterwards run `pnpm bank:build` and
 * `pnpm puzzles:schedule` to apply vetoes.
 */

import { writeFileSync } from 'node:fs';
import { emitKeypressEvents } from 'node:readline';
import { readBank, readReview } from '../bank.ts';
import { dataPath } from '../words.ts';

const onlyLength = process.argv[2] ? Number(process.argv[2]) : null;
const review = readReview();
const decided = new Set([...review.approved, ...review.vetoed]);
const queue = readBank().filter(
  (w) =>
    !decided.has(w.word) &&
    w.giveaways.length === 0 &&
    (!onlyLength || w.word.length === onlyLength),
);

if (queue.length === 0) {
  console.log('Nothing left to review.');
  process.exit(0);
}
if (!process.stdin.isTTY) throw new Error('bank:review needs an interactive terminal.');

const save = () => {
  review.approved.sort();
  review.vetoed.sort();
  writeFileSync(dataPath('review.json'), JSON.stringify(review, null, 2) + '\n');
};

let index = 0;
let approved = 0;
let vetoed = 0;
const show = () => {
  const w = queue[index];
  if (!w) return;
  const greens = w.greens.join(' ');
  process.stdout.write(
    `\n${index + 1}/${queue.length}  ${w.word.toUpperCase()}  familiarity ${w.zipf}  ` +
      `decoys ${w.decoys.toUpperCase()}  greens by slot ${greens}\n[a]pprove  [v]eto  [s]kip  [q]uit > `,
  );
};

const finish = () => {
  process.stdout.write(`\n\nApproved ${approved}, vetoed ${vetoed}. Saved to data/review.json.\n`);
  if (vetoed)
    process.stdout.write('Run pnpm bank:build && pnpm puzzles:schedule to apply the vetoes.\n');
  process.exit(0);
};

emitKeypressEvents(process.stdin);
process.stdin.setRawMode(true);
process.stdin.on('keypress', (_text: string, key: { name?: string; ctrl?: boolean }) => {
  const word = queue[index]?.word;
  if (!word) return;
  if (key.name === 'q' || (key.ctrl && key.name === 'c')) finish();
  else if (key.name === 'a') {
    review.approved.push(word);
    approved++;
  } else if (key.name === 'v') {
    review.vetoed.push(word);
    vetoed++;
  } else if (key.name !== 's') return;
  save();
  if (++index >= queue.length) finish();
  show();
});
show();
