/**
 * Games against the bot, and the words it knows.
 *
 * None of them uses a word a real game could, so they can't spoil one or use
 * up its supply, and none is in Down to one either. That leaves two kinds of
 * word. The player solves one the daily turned down because its own letters
 * spell a big part of it, which is fine here since the bot never plays that as
 * a hint. The bot gets one the daily has no use for, like a plural or past
 * tense, but only where nothing gives it away.
 */

import { createHash } from 'node:crypto';
import { EXTRA_LENGTH, type PuzzleWord } from '@two-down/game';
import { commonHintWords, type BankWord } from './bank.ts';
import { chooseDecoys } from './decoys.ts';
import { schedulable } from './schedule.ts';
import { RUDE, UNFIT, type SoloData } from './solo.ts';
import { FAMILIAR_ZIPF } from './words.ts';

/** Names the word list also has as words, and words with a side to them that a friendly game can do without. */
const UNFRIENDLY = [
  ...['alaska', 'bruins', 'centre', 'mickey', 'palmer', 'reeves'],
  ...['mating', 'rubbed', 'capped', 'firing'],
];
/** Words the player has to solve are ones most people know well. */
const WELL_KNOWN_ZIPF = 3.8;
/** How many games there are before they come round again. */
export const BOT_GAMES = 50;
/** The longest hint it thinks of. */
const LONGEST = 8;

export interface BotData {
  /** The player solves the first word, the bot the second. */
  games: { words: [PuzzleWord, PuzzleWord] }[];
  /** Every word the bot knows, in groups from most to least familiar, with spaces between. */
  knows: { zipf: number; words: string }[];
}

export function buildBot(
  bank: readonly BankWord[],
  familiarity: Map<string, number>,
  vetoed: readonly string[],
  solo: SoloData,
): BotData {
  const zipf = (w: string) => familiarity.get(w) ?? 0;
  const common = commonHintWords(familiarity);
  const real = new Set(schedulable(bank, false).map((w) => w.word));
  const taken = new Set([
    ...vetoed,
    ...UNFIT,
    ...UNFRIENDLY,
    ...solo.downToOne.map((t) => t.word),
    ...solo.whatFits.flatMap((r) => r.fits),
  ]);
  const shuffled = <T extends PuzzleWord>(words: readonly T[], use: string) => {
    const key = ({ word }: T) => createHash('sha256').update(`2down:${use}:${word}`).digest('hex');
    return words.toSorted((a, b) => (key(a) < key(b) ? -1 : 1));
  };
  const spare = (word: string) => !real.has(word) && !taken.has(word) && !RUDE.test(word);

  const yours = shuffled(
    bank.filter(
      (w) => w.word.length === EXTRA_LENGTH && w.zipf >= WELL_KNOWN_ZIPF && spare(w.word),
    ),
    'bot-yours',
  );
  const inBank = new Set(bank.map((w) => w.word));
  const theirs = shuffled(
    common
      .filter(
        (w) => w.length === EXTRA_LENGTH && zipf(w) >= FAMILIAR_ZIPF && spare(w) && !inBank.has(w),
      )
      .flatMap((word) => {
        const choice = chooseDecoys(word, common);
        return choice?.inherentGiveaways.length === 0 ? [{ word, decoys: choice.decoys }] : [];
      }),
    'bot-theirs',
  );
  const games = theirs.slice(0, BOT_GAMES).map(({ word, decoys }): BotData['games'][number] => {
    const i = yours.findIndex((w) => w.word.slice(0, 3) !== word.slice(0, 3));
    const [mine] = yours.splice(i, 1);
    if (!mine) throw new Error('Ran out of words for games against the bot.');
    return {
      words: [
        { word: mine.word, decoys: mine.decoys },
        { word, decoys },
      ],
    };
  });

  const groups = new Map<number, string[]>();
  for (const w of common) {
    if (w.length > LONGEST || RUDE.test(w)) continue;
    const tenth = Math.round(zipf(w) * 10) / 10;
    groups.set(tenth, [...(groups.get(tenth) ?? []), w]);
  }
  const knows = [...groups]
    .sort(([a], [b]) => b - a)
    .map(([z, words]) => ({ zipf: z, words: words.sort().join(' ') }));
  return { games, knows };
}

export const serializeBot = (bot: BotData) => JSON.stringify(bot, null, 1) + '\n';
