/** Builds and checks everything in the vault: the daily schedule, the practice pool and the extra games. */

import { LAUNCH_DATE, TEST_START, addDays, daysBetween, type IsoDate } from '@two-down/game';
import type { BankWord } from './bank.ts';
import { buildExtra } from './extra.ts';
import { buildPractice, checkPractice, practiceWords, type Practice } from './practice.ts';
import { buildSchedule, checkSchedule, type Schedule } from './schedule.ts';
import type { Vault } from './vault.ts';

/** The schedule runs a year from launch day, or from the first test day until launch is set. */
const DAYS = 366;
/**
 * A rebuild leaves this many days after today alone. A rebuild only goes live
 * when its pull request merges, so this is also how long there is to merge it
 * before a day's puzzle would change after people had played it.
 */
const KEPT_DAYS = 3;

/** The last day a rebuild today can't change. */
export const frozenThrough = (utcToday: IsoDate) => addDays(utcToday, KEPT_DAYS);
export const utcToday = (): IsoDate => new Date().toISOString().slice(0, 10);

export interface Previous {
  schedule: Schedule;
  /** Leave out to replace the practice pool with a new one. */
  practice?: Practice;
  extra?: Practice;
  retired: readonly string[];
}

export function buildVault(options: {
  bank: readonly BankWord[];
  seed: string;
  previous: Previous;
  today: IsoDate;
}): Vault {
  const { bank, seed, previous, today } = options;
  const retired = [...previous.retired];
  const { start } = previous.schedule;
  const schedule = buildSchedule({
    bank,
    seed,
    start,
    days: daysBetween(start, LAUNCH_DATE ?? TEST_START) + DAYS,
    launched: LAUNCH_DATE !== null,
    previous: previous.schedule,
    frozenThrough: frozenThrough(today),
    reserved: new Set([...practiceWords(previous.practice), ...retired]),
  });
  const practice = buildPractice({
    bank,
    seed,
    schedule,
    retired,
    ...(previous.practice && { previous: previous.practice }),
  });
  const extra = buildExtra({ bank, seed, previous: previous.extra });
  const vault = { seed, schedule, practice, extra, retired };
  const problems = checkVault(vault, bank, today);
  if (problems.length) throw new Error(problems.join('\n'));
  return vault;
}

/** Problems with the puzzles, as sentences that name words; empty when they're sound. */
export function checkVault(vault: Vault, bank: readonly BankWord[], today: IsoDate): string[] {
  const { schedule, practice, extra, retired } = vault;
  const reserved = new Set([...practiceWords(practice), ...retired]);
  return [
    ...checkSchedule(schedule, bank, reserved, frozenThrough(today)),
    ...checkPractice(practice, bank, schedule),
    ...(extra ? checkPractice(extra, bank, schedule, 'extra') : []),
  ];
}

/** What a build made, without giving a word away. */
export function summary({ schedule, practice, extra }: Vault): string {
  const last = schedule.puzzles.at(-1)?.date ?? schedule.start;
  return `${schedule.puzzles.length} daily puzzles, ${schedule.start} to ${last}, ${practice.puzzles.length} practice puzzles and ${extra?.puzzles.length ?? 0} extra games`;
}
