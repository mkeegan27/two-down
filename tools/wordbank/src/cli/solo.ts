/**
 * Rebuilds `data/solo.json`, the lab's solo puzzles.
 *
 *   pnpm puzzles:solo
 */

import { writeFileSync } from 'node:fs';
import { readBank, readReview } from '../bank.ts';
import { buildSolo, serializeSolo } from '../solo.ts';
import { dataPath, readFamiliarity } from '../words.ts';

const solo = buildSolo(readBank(), readFamiliarity(), readReview().vetoed);
writeFileSync(dataPath('solo.json'), serializeSolo(solo));
console.log(
  `Rebuilt data/solo.json: ${solo.downToOne.length} words, ${solo.whatFits.length} hints`,
);
