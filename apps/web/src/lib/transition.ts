/**
 * Moving between screens. The old screen dissolves into the new one, so there's
 * never a blank page in between, and tiles that are on both (a word just
 * played, the words just solved) travel from one to the other.
 *
 * It's the browser's own View Transitions. Preact hands over each redraw, and
 * one that changes the screen is made inside a transition. Browsers without
 * them, and anyone with Reduce Motion on, just get the new screen.
 *
 * A tile that leaves a screen has a `data-leaves` name, and one that takes its
 * place on the next has the same name in `data-arrives`.
 */

import { options } from 'preact';
import { forgetBoard, reducedMotion } from './motion';

/** Screens you look at and come back from. The ones behind are as you left them. */
const ASIDES: ReadonlySet<string> = new Set([
  'about',
  'code',
  'games',
  'past-game',
  'practice',
  'privacy',
  'setup',
  'stats',
  'team-settings',
]);

/** Set for a change on the same screen that should dissolve too. */
let swapping = false;

/** Dissolves the next redraw, though it stays on the same screen. */
export function dissolveNext(): void {
  swapping = true;
}

/**
 * Starts watching. `place` says which screen the app is on. `hold`, while a
 * game is being fetched, is a promise to wait for before drawing the next one.
 */
export function smoothScreens(place: () => string, hold: () => Promise<void> | null): void {
  let shown = place();
  let behind: readonly { place: string; y: number }[] = [];

  // A swipe back that the browser has already animated isn't dissolved as well.
  let swiped = false;
  window.addEventListener(
    'popstate',
    (event) => {
      swiped = event.hasUAVisualTransition;
    },
    { capture: true },
  );

  options.debounceRendering = (draw) => {
    // A move sets several signals in a row. By the microtask they're all in.
    queueMicrotask(() => {
      const wait = place() === shown ? null : hold();
      if (wait) void wait.then(redraw);
      else redraw();
    });

    function redraw() {
      const next = place();
      if (next === shown) {
        if (swapping) swap(draw);
        else draw();
        swapping = false;
        return;
      }
      swapping = false;
      const at = ASIDES.has(shown) ? behind.findIndex((b) => b.place === next) : -1;
      const back = behind[at];
      // One can open another, as the list of games does with a game.
      if (back) behind = behind.slice(0, at);
      else behind = ASIDES.has(next) ? [...behind, { place: shown, y: window.scrollY }] : [];
      shown = next;
      forgetBoard();
      const still = swiped;
      swiped = false;
      change(still, () => {
        draw();
        if (!back) return;
        // Its entrance has played, so it doesn't play again.
        window.scrollTo(0, back.y);
        // What's still loading goes on moving, and has no end to skip to.
        for (const a of document.getAnimations()) {
          if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
        }
      });
    }
  };
}

/** The same screen with other things on it, so what hasn't changed holds perfectly still. */
function swap(draw: () => void): void {
  const root = document.documentElement;
  root.classList.add('swapping');
  const done = () => {
    root.classList.remove('swapping');
  };
  const transition = change(false, draw);
  if (transition) transition.finished.then(done, done);
  else done();
}

function change(still: boolean, draw: () => void): ViewTransition | null {
  // Older browsers don't have it, whatever the types say.
  if (!('startViewTransition' in document) || reducedMotion() || still) {
    draw();
    return null;
  }
  const leaving = marked('leaves');
  for (const [name, tile] of leaving) tile.style.viewTransitionName = `tile-${name}`;
  let arriving: HTMLElement[] = [];
  const transition = document.startViewTransition(() => {
    for (const tile of leaving.values()) tile.style.viewTransitionName = '';
    draw();
    arriving = Array.from(marked('arrives')).flatMap(([name, tile]) => {
      if (leaving.get(name)?.textContent !== tile.textContent) return [];
      tile.style.viewTransitionName = `tile-${name}`;
      // It comes from the last screen, so it isn't dropped in as well.
      for (const a of tile.getAnimations()) a.cancel();
      return [tile];
    });
  });
  // The browser gives taps in the middle of this to nothing at all. So a touch ends it, and its
  // tap goes to whatever is there.
  const touched = () => {
    transition.skipTransition();
    window.addEventListener('click', passOn, { capture: true, once: true });
  };
  window.addEventListener('pointerdown', touched, { capture: true, once: true });
  const done = () => {
    window.removeEventListener('pointerdown', touched, { capture: true });
    for (const tile of arriving) tile.style.viewTransitionName = '';
  };
  // Skipped, when the page is in the background or another screen comes at once, is fine.
  transition.ready.catch(() => undefined);
  transition.finished.then(done, done);
  return transition;
}

/** Hands a tap that hit no element to the button under it. */
function passOn(event: MouseEvent): void {
  if (event.target !== document.documentElement) return;
  const under = document.elementFromPoint(event.clientX, event.clientY);
  const control = under?.closest<HTMLElement>('button, a, label, input');
  if (control instanceof HTMLInputElement) control.focus();
  control?.click();
}

/** The tiles with a `data-leaves` or `data-arrives` name, the first of each. */
function marked(what: 'leaves' | 'arrives'): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>();
  for (const tile of document.querySelectorAll<HTMLElement>(`[data-${what}]`)) {
    const name = tile.dataset[what] ?? '';
    if (!found.has(name)) found.set(name, tile);
  }
  return found;
}
