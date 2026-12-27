/**
 * Rebuilds `data/bot.json`, the games against the bot and the words it knows.
 *
 *   pnpm puzzles:bot
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { readBank, readReview } from '../bank.ts';
import { buildBot, serializeBot } from '../bot.ts';
import type { SoloData } from '../solo.ts';
import { dataPath, readFamiliarity } from '../words.ts';

const solo = JSON.parse(readFileSync(dataPath('solo.json'), 'utf8')) as SoloData;
const bot = buildBot(readBank(), readFamiliarity(), readReview().vetoed, solo);
writeFileSync(dataPath('bot.json'), serializeBot(bot));
console.log(`Rebuilt data/bot.json: ${bot.games.length} games`);
