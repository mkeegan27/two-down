/**
 * The sample puzzles in `data/puzzles.json`, which tests, PR previews and local
 * servers play. They use only words the real scheduler refuses, the ones whose
 * own letters give them away, so a sample can never be a real answer.
 */

import { TEST_START, type PuzzleList } from '@two-down/game';
import type { BankWord } from './bank.ts';
import { buildExtra } from './extra.ts';
import { buildPractice, type Practice } from './practice.ts';
import { buildSchedule } from './schedule.ts';

/** Whole weeks, so each repeat keeps its 8-letter Sundays. */
const SAMPLE_DAYS = 28;
const SAMPLE_PRACTICE = 12;
const SAMPLE_EXTRA = 30;

export function buildSamples(
  bank: readonly BankWord[],
): PuzzleList & { practice: Practice; extra: Practice } {
  const never = bank.filter((w) => w.giveaways.length > 0).map((w) => ({ ...w, giveaways: [] }));
  const schedule = buildSchedule({
    bank: never,
    seed: 'sample',
    start: TEST_START,
    days: SAMPLE_DAYS,
    launched: false,
  });
  const practice = buildPractice({ bank: never, seed: 'sample', schedule, size: SAMPLE_PRACTICE });
  const extra = buildExtra({ bank: never, seed: 'sample', size: SAMPLE_EXTRA });
  return { sample: true, schedule, practice, extra };
}

export const serializeSamples = (samples: ReturnType<typeof buildSamples>) =>
  JSON.stringify(samples, null, 1) + '\n';
