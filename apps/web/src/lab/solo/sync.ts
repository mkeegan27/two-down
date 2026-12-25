/**
 * Keeps the scores on this phone and on the server the same. The phone's copy
 * is what's on screen, so nothing waits for this, and a score that couldn't be
 * sent goes along the next time the game is opened.
 */

import { signal } from '@preact/signals';
import { aheadOf, type SoloWord } from '@two-down/game';
import { countSoloPlay, fetchSolo, sendSolo } from '../../lib/api';
import { loadPlayed, played, unreachable } from './played';
import { addScores, cleared, scores } from './scores';

/** The server takes up to 20 words at once, and playing half as many again is quick. */
const AT_ONCE = 10;

/** Whether the server has answered, or couldn't be reached, since the game was opened. */
export const synced = signal(false);

// One at a time: a phone gets its cookie with the first score it sends, and
// two at once would each get their own.
let last: Promise<void> = Promise.resolve();
function inTurn(job: () => Promise<void>): Promise<void> {
  // It's all tried again next time, so there's nothing to say if it fails.
  last = last.then(job).catch(() => undefined);
  return last;
}

/** Puts scores from the server with the ones here. */
export async function bring(theirs: readonly SoloWord[]): Promise<void> {
  // If they couldn't be had, that's on screen with a button to try again, so leave it be.
  if (theirs.length > 0 && !unreachable.value) await loadPlayed();
  addScores(theirs, played.value ?? []);
}

/** Brings this phone and the server up to date with each other. */
export function sync(): Promise<void> {
  return inTurn(async () => {
    const theirs = await fetchSolo();
    const ours = aheadOf(scores.value.words, theirs);
    await bring(theirs);
    synced.value = true;
    for (let i = 0; i < ours.length; i += AT_ONCE) await sendSolo(ours.slice(i, i + AT_ONCE));
  }).finally(() => (synced.value = true));
}

/** Sends a new best. */
export function sendBest(id: string): Promise<void> {
  return inTurn(async () => {
    const word = cleared(id);
    if (word) await sendSolo([word]);
  });
}

/** The day each kind of play was last counted, so it's only sent once a day. */
const counted = { hint: '', guess: '' };

/** Lets the server count this player for today, whether or not they clear a word. */
export function countPlay(as: 'hint' | 'guess'): void {
  const today = new Date().toDateString();
  if (counted[as] === today) return;
  counted[as] = today;
  void inTurn(() => countSoloPlay(as));
}
