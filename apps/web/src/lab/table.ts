import { newGame } from '@two-down/game';
import { useLayoutEffect } from 'preact/hooks';
import * as api from '../lib/api';
import { describeError } from '../lib/describe';
import { boardChanging, settleBoard, shake } from '../lib/motion';
import { YOU } from '../lib/solo';
import { announce, busy, draft, guessDraft, mode, notice, playMode, soloGame } from '../store';

/**
 * The game's own keys, for a lab page. They type into the store's solo game,
 * so a page lays its letters out there. It stays in memory and is never saved.
 */
function lay(side: { word: string; decoys: string }, typing: 'hint' | 'guess'): void {
  playMode.value = 'solo';
  soloGame.value = newGame({ words: [side, side] }, { firstSeat: YOU, maxTurns: null });
  mode.value = typing;
  clearTyping();
  busy.value = false;
}

/** Deals a word's tiles to spell hints from (`Hand`), or takes guesses at it (`GuessKeys`). */
export function useTable(
  { word, decoys }: { word: string; decoys: string },
  typing: 'hint' | 'guess',
): void {
  useLayoutEffect(() => {
    lay({ word, decoys }, typing);
  }, [word, decoys, typing]);
}

/** The whole keyboard (`GuessKeys`), for words of up to `most` letters, typed into `guessDraft`. */
export function useLetters(most: number): void {
  useLayoutEffect(() => {
    lay({ word: 'x'.repeat(most), decoys: '' }, 'guess');
  }, [most]);
}

export function clearTyping(): void {
  draft.value = [];
  guessDraft.value = '';
  notice.value = null;
}

/** Says why a word can't be played. */
export function refuse(why: string): void {
  notice.value = why;
  announce(why);
  shake();
}

/** Whether `word` is in the play dictionary. If it isn't, or there's no telling, says so. */
export async function isRealWord(word: string): Promise<boolean> {
  const about = { partner: 'your partner', length: word.length };
  try {
    if ((await api.checkWords([word])).isWord(word)) return true;
    refuse(describeError('not-a-word', word, about));
  } catch {
    refuse(describeError('network', undefined, about));
  }
  return false;
}

/**
 * After `noteBoard(true)`: the tiles just played go from the row they were
 * typed in to the last row that matches `rows`, as on the turn screen.
 */
export function useLanding(rows: string): void {
  useLayoutEffect(() => {
    if (!boardChanging()) return;
    settleBoard(Array.from(document.querySelectorAll<HTMLElement>(rows)).at(-1) ?? null);
  });
}
