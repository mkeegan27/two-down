/**
 * The phone's own way back: a swipe from the edge on an iPhone, the back
 * gesture or button on Android, and the browser's arrow. It does what the
 * Back arrow on the screen does.
 *
 * The browser's history holds one entry for each step back there is to take
 * from where the player is: none on the start screen, one in a game, two in a
 * past game opened from the list. `keepHistory` adds and drops entries as they
 * move around. When the browser goes back one by itself, that was the player,
 * so it presses Back for them. Whatever that does is what the arrow does, so
 * nothing about leaving a game is decided here.
 */

import { effect, signal } from '@preact/signals';
import { onceDrawn } from './transition';

export interface Place {
  /** How many times Back can be taken from here before there's nothing of the app's behind it. */
  steps: number;
  /** The address to show, or null to leave it as it is. */
  address: string | null;
  /** Where it was opened from, kept with its entry so a reload still knows. */
  from?: string | undefined;
}

/** The sheet that's up, if any. Back puts it away before anything else. `now` skips its slide. */
export const sheet = signal<{ shut: (now: boolean) => void } | null>(null);

const entry = () => (history.state ?? {}) as { steps?: number; from?: string };
/** The steps back the browser has. */
export const stepsKept = () => entry().steps ?? 0;
export const openedFrom = () => entry().from;

/** Longer than any browser takes to go back within a page. */
const SETTLE_MS = 1000;

/**
 * Starts keeping the history in step. `here` says where the player is, from
 * signals. `leave` is Back on a screen without an arrow. `reopen` is the
 * browser going forward again: it opens what's at the address, if it can.
 */
export function keepHistory({
  here,
  leave,
  reopen,
}: {
  here: () => Place;
  leave: () => void;
  reopen: () => void;
}): void {
  /** Set while the browser drops entries, which it does in its own time. */
  let settling: ReturnType<typeof setTimeout> | undefined;
  /** Set from the player going back until Back has been pressed for them. */
  let pressing = false;

  const wanted = (): Place => {
    const place = here();
    return sheet.value ? { ...place, steps: place.steps + 1 } : place;
  };

  function sync(): void {
    if (settling !== undefined || pressing) return;
    const { steps, address, from } = wanted();
    const kept = stepsKept();
    if (steps < kept) {
      settling = setTimeout(() => {
        settling = undefined;
        history.replaceState({ steps }, '');
        sync();
      }, SETTLE_MS);
      history.go(steps - kept);
    } else if (steps > kept) {
      // Browsers skip entries added without a tap, so a game that opened by itself waits for one.
      if (!tapped()) return;
      for (let n = kept + 1; n <= steps; n++) {
        history.pushState({ steps: n, from }, '', n === steps ? address : null);
      }
    } else if (address !== null && address !== location.pathname) {
      history.replaceState({ steps, from }, '', address);
    }
  }

  // Once for a move that goes by way of the start screen, and before the next screen is drawn: an
  // iPhone keeps a picture of the page as it was, to show under the swipe.
  let queued = false;
  function queueSync(): void {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      sync();
    });
  }

  effect(() => {
    wanted();
    queueSync();
  });

  window.addEventListener('popstate', (event) => {
    if (settling !== undefined) {
      clearTimeout(settling);
      settling = undefined;
      sync();
      return;
    }
    // In the middle of a change of screens, the arrow on the page is still the last screen's.
    pressing = true;
    onceDrawn(() => {
      pressing = false;
      const { steps } = wanted();
      if (stepsKept() < steps) press(event.hasUAVisualTransition);
      else if (stepsKept() > steps) reopen();
      // Back can take a while, as when a move is on its way, or lead to a screen with its own Back.
      queueSync();
    });
  });

  function press(swiped: boolean): void {
    const arrow = document.querySelector<HTMLElement>('.back');
    if (sheet.value) sheet.value.shut(swiped);
    else if (arrow) arrow.click();
    else leave();
  }

  for (const tap of ['click', 'keydown', 'touchend']) {
    window.addEventListener(tap, queueSync, { passive: true });
  }
}

/** Whether the player has just tapped or typed. Older browsers don't say. */
function tapped(): boolean {
  const activation = navigator.userActivation as UserActivation | undefined;
  return activation?.isActive ?? true;
}
