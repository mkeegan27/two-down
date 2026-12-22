/**
 * Rebuilds `data/puzzles.json`, the sample puzzles.
 *
 *   pnpm puzzles:samples
 */

import { writeFileSync } from 'node:fs';
import { readBank } from '../bank.ts';
import { buildSamples, serializeSamples } from '../samples.ts';
import { dataPath } from '../words.ts';

writeFileSync(dataPath('puzzles.json'), serializeSamples(buildSamples(readBank())));
console.log('Rebuilt data/puzzles.json');
