/**
 * Rebuilds `data/bank.json` from the dictionary, the familiarity snapshot and
 * the review decisions.
 *
 *   pnpm bank:build
 */

import { writeFileSync } from 'node:fs';
import { buildBank, readReview, serializeBank } from '../bank.ts';
import { dataPath, readDictionary, readFamiliarity } from '../words.ts';

const started = performance.now();
const bank = buildBank(readDictionary(), readFamiliarity(), readReview());
writeFileSync(dataPath('bank.json'), serializeBank(bank));

const count = (n: number) => bank.filter((w) => w.word.length === n).length;
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  `bank.json: ${count(6)} six-letter, ${count(7)} seven-letter, ${count(8)} eight-letter words (${seconds}s)`,
);
