/**
 * Rebuilds `data/golf.json`, the words for hint golf.
 *
 *   pnpm puzzles:golf
 */

import { writeFileSync } from 'node:fs';
import { readBank } from '../bank.ts';
import { buildGolf, serializeGolf } from '../golf.ts';
import { dataPath, readFamiliarity } from '../words.ts';

const golf = buildGolf(readBank(), readFamiliarity());
writeFileSync(dataPath('golf.json'), serializeGolf(golf));
console.log(`Rebuilt data/golf.json: ${golf.holes.length} words`);
