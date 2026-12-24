/**
 * `data/party.json`, the words the hint party prototype plays. Its secrets are
 * only words the real scheduler refuses, the ones whose own letters give them
 * away, so a round can never spoil a real answer.
 */

import type { BankWord } from './bank.ts';

export interface PartyWords {
  secrets: { word: string; decoys: string }[];
  /** Words the robots know, most familiar first, joined with spaces. */
  robots: string;
}

/** Seven letters, like most days. */
const LENGTH = 7;
/** Words a robot may hint with: ones that come to mind. */
const HINT_ZIPF = 3.8;
/** How words begin that are legal to play, but not for a robot to bring up. */
const CRUDE =
  /^(anal|anus|arse|ass|bitch|boob|cock|crap|cum|damn|dick|fuck|hell|piss|poop|porn|prick|rape|sex|shit|slut|suck|tit|turd|whore)/;

export function buildParty(
  bank: readonly BankWord[],
  familiarity: ReadonlyMap<string, number>,
): PartyWords {
  const secrets = bank
    .filter((w) => w.word.length === LENGTH && w.giveaways.length > 0)
    .map(({ word, decoys }) => ({ word, decoys }));
  const secret = new Set(secrets.map((s) => s.word));
  // Seven-letter words are for guessing, so every secret has to be one they know.
  const knows = (w: string, zipf: number) =>
    w.length === LENGTH || (w.length >= 3 && w.length < LENGTH && zipf >= HINT_ZIPF);
  const known = [...familiarity]
    .filter(([w, zipf]) => secret.has(w) || (knows(w, zipf) && !CRUDE.test(w)))
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  return { secrets, robots: known.map(([w]) => w).join(' ') };
}

export const serializeParty = (words: PartyWords) => JSON.stringify(words, null, 1) + '\n';
