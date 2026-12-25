/**
 * Opening the lab's solo game from the start screen, without loading a new
 * page. Its file is only downloaded then, so nobody else ever gets it.
 */

import { signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { go } from '../lab/path';
import { fetchSolo } from './api';
import { hasSoloCopy, loadSolo, saveSolo } from './storage';
import { announce, busy, goToStart, notice, screen } from '../store';

/** The lab, once it's here. */
export const labPage = signal<ComponentType | null>(null);

export async function openLab(to: string): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  notice.value = null;
  try {
    labPage.value = (await import('../lab/Lab')).Lab;
    go(to);
    screen.value = 'lab';
  } catch {
    notice.value = 'Couldn’t open the game. Check your connection and try again.';
    announce(notice.value);
  }
  busy.value = false;
}

/**
 * Asks the server once for scores this phone has no copy of, because the
 * browser cleared it. They show the next time the start screen opens, so
 * nothing on it moves.
 */
export async function findScores(): Promise<void> {
  if (hasSoloCopy()) return;
  try {
    const words = await fetchSolo();
    if (words.length > 0) await (await import('../lab/solo/sync')).bring(words);
    else saveSolo(loadSolo());
  } catch {
    // It asks again next time.
  }
}

/** The browser's own back and forward, out of the lab and into it again. */
export function watchLab(): void {
  window.addEventListener('popstate', () => {
    const inLab = location.pathname.startsWith('/lab');
    if (inLab && labPage.value) screen.value = 'lab';
    else if (!inLab && screen.value === 'lab') goToStart();
  });
}
