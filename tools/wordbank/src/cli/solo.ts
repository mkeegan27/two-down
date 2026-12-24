/**
 * Rebuilds `data/solo.json`, the lab's solo puzzles.
 *
 *   pnpm puzzles:solo
 */

import { writeFileSync } from 'node:fs';
import { readBank } from '../bank.ts';
import { buildSolo, serializeSolo } from '../solo.ts';
import { dataPath, readFamiliarity } from '../words.ts';

const solo = buildSolo(readBank(), readFamiliarity());
writeFileSync(dataPath('solo.json'), serializeSolo(solo));
console.log(
  `Rebuilt data/solo.json: ${solo.downToOne.length} pairs of words, ${solo.whatFits.length} hints`,
);
