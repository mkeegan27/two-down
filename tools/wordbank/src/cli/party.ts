/**
 * Rebuilds `data/party.json`, the hint party prototype's words.
 *
 *   pnpm party:words
 */

import { writeFileSync } from 'node:fs';
import { readBank } from '../bank.ts';
import { buildParty, serializeParty } from '../party.ts';
import { dataPath, readFamiliarity } from '../words.ts';

writeFileSync(dataPath('party.json'), serializeParty(buildParty(readBank(), readFamiliarity())));
console.log('Rebuilt data/party.json');
