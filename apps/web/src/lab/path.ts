import { batch, signal } from '@preact/signals';
import { openedFrom, stepsKept, type Place } from '../lib/history';
import { goToStart, screen } from '../store';

/** Whether the address is one of the lab's: Down to one, or an experiment. */
export const inLab = () => /^\/(down-to-one|lab)(\/|$)/.test(location.pathname);

/** The address of the lab page on screen. The lab's pages swap in place, without a reload. */
export const path = signal(location.pathname);

/** Whether that page's game is over, and showing how it went. */
export const over = signal(false);

/** Which screen the lab is on, so that one can dissolve into the next. */
export const labPlace = () => `${path.value}${over.value ? ' over' : ''}`;

/** What the page on screen was opened from, if that's where its Back goes. */
export const from = signal(openedFrom());

/** Opens another lab page. */
export function go(to: string, openedFrom?: string): void {
  batch(() => {
    over.value = false;
    from.value = openedFrom;
    path.value = to;
  });
}

/** Shows the page at the address, after the browser has gone to it. */
export function arrive(): void {
  go(location.pathname, openedFrom());
}

/**
 * The steps back from a page to the start screen: one word of a list is behind
 * the list, and in the lab, each part of the address is one.
 */
const depth = () => {
  const parts = path.value.split('/').filter(Boolean);
  if (parts[0] === 'lab') return parts.length;
  return from.value || (parts[1] === 'words' && parts.length > 2) ? 2 : 1;
};

/** Where the player is, for the browser's history, when the start screen is behind the lab. */
export const labInHistory = (): Place => ({
  steps: depth(),
  address: path.value,
  from: from.value,
});

/** The same for a lab opened by its address, with nothing of the app's behind its first page. */
export function linkedLabInHistory(): () => Place {
  let first = depth() - stepsKept();
  return () => {
    first = Math.min(first, depth());
    return { ...labInHistory(), steps: depth() - first };
  };
}

/** Back to the start screen, which is a new page if this one was opened by its address. */
export function goHome(): void {
  if (screen.value === 'lab') goToStart();
  else location.assign('/');
}
