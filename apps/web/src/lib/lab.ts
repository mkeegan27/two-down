/**
 * Opening the lab's solo game from the start screen, without loading a new
 * page. Its file is only downloaded then, so nobody else ever gets it.
 */

import { signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { go } from '../lab/path';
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

/** The browser's own back and forward, out of the lab and into it again. */
export function watchLab(): void {
  window.addEventListener('popstate', () => {
    const inLab = location.pathname.startsWith('/lab');
    if (inLab && labPage.value) screen.value = 'lab';
    else if (!inLab && screen.value === 'lab') goToStart();
  });
}
