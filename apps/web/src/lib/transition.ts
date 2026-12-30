/**
 * Moving between screens. The old screen dissolves into the new one, so there's
 * never a blank page in between, and tiles that are on both (a word just
 * played, the words just solved) travel from one to the other.
 *
 * It's the browser's own View Transitions. Preact hands over each redraw, and
 * one that changes the screen is made inside a transition. Browsers without
 * them, and anyone with Reduce Motion on, just get the new screen.
 *
 * Switching between light and dark is one too: see `recolor`.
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

/** Screens the app has moved to that aren't on the page yet. */
let undrawn = 0;
let whenDrawn: (() => void)[] = [];

/** Calls `run` once the page shows the screen the app is on: at once, unless one is on its way. */
export function onceDrawn(run: () => void): void {
  if (undrawn === 0) run();
  else whenDrawn.push(run);
}

function drawn(): void {
  undrawn -= 1;
  if (undrawn > 0) return;
  const waiting = whenDrawn;
  whenDrawn = [];
  for (const run of waiting) run();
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
      // If it didn't change the screen, the next change isn't its.
      setTimeout(() => (swiped = false));
    },
    { capture: true },
  );

  options.debounceRendering = (draw) => {
    // A move sets several signals in a row. By the microtask they're all in.
    queueMicrotask(() => {
      const wait = place() === shown ? null : hold();
      if (!wait) {
        redraw();
        return;
      }
      undrawn += 1;
      void wait.then(redraw).finally(drawn);
    });

    function redraw() {
      const next = place();
      if (next === shown) {
        draw();
        return;
      }
      const at = ASIDES.has(shown) ? behind.findIndex((b) => b.place === next) : -1;
      const back = behind[at];
      // One can open another, as the list of games does with a game.
      if (back) behind = behind.slice(0, at);
      else behind = ASIDES.has(next) ? [...behind, { place: shown, y: window.scrollY }] : [];
      shown = next;
      forgetBoard();
      const still = swiped;
      swiped = false;
      undrawn += 1;
      change(still, () => {
        try {
          draw();
        } finally {
          drawn();
        }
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

/**
 * Changes the colors of the whole page at once. With `from`, the option that
 * was tapped, the new colors open out from it, block-shaped, until they fill
 * the screen. Without it, one set of colors fades into the other.
 */
export function recolor(draw: () => void, from?: HTMLElement): void {
  if (!canDissolve()) {
    draw();
    return;
  }
  const root = document.documentElement;
  if (from) {
    const { top, right, bottom, left } = from.getBoundingClientRect();
    const sides = [top, root.clientWidth - right, window.innerHeight - bottom, left];
    root.style.setProperty('--recolor-from', sides.map((side) => `${side}px`).join(' '));
  }
  root.dataset.recolor = from ? 'open' : 'fade';
  const transition = document.startViewTransition(draw);
  recoloring = transition;
  const passed = passTouches(transition);
  const done = () => {
    passed();
    // Another choice can come before this one has finished.
    if (recoloring !== transition) return;
    delete root.dataset.recolor;
    root.style.removeProperty('--recolor-from');
  };
  transition.ready.catch(() => undefined);
  transition.finished.then(done, done);
}

/** The latest change of colors. */
let recoloring: ViewTransition | null = null;

/** Older browsers don't have View Transitions, whatever the types say. */
function canDissolve(): boolean {
  return 'startViewTransition' in document && !reducedMotion();
}

function change(still: boolean, draw: () => void): void {
  if (!canDissolve() || still) {
    draw();
    return;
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
  const passed = passTouches(transition);
  const done = () => {
    passed();
    for (const tile of arriving) tile.style.viewTransitionName = '';
  };
  // Skipped, when the page is in the background or another screen comes at once, is fine.
  transition.ready.catch(() => undefined);
  transition.finished.then(done, done);
}

/**
 * The browser gives taps in the middle of a transition to nothing at all. So a
 * touch ends it, and its tap goes to whatever is there. Call what this returns
 * once the transition is over.
 */
function passTouches(transition: ViewTransition): () => void {
  const touched = (event: PointerEvent) => {
    transition.skipTransition();
    if (event.target === document.documentElement && event.button === 0) passOn(event);
  };
  window.addEventListener('pointerdown', touched, { capture: true, once: true });
  return () => {
    window.removeEventListener('pointerdown', touched, { capture: true });
  };
}

/** How far a finger can stray, in px, and still be tapping. */
const TAP_SLOP = 10;

/**
 * Hands a tap that landed on no element to the button under it, as the finger lifts. It can't
 * wait for the click: Safari on iPhone doesn't send one for a tap on nothing.
 */
function passOn(down: PointerEvent): void {
  const over = new AbortController();
  const options = { capture: true, signal: over.signal };
  const lifted = (up: PointerEvent) => {
    if (up.pointerId !== down.pointerId) return;
    over.abort();
    const strayed = Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY);
    if (up.type === 'pointercancel' || strayed > TAP_SLOP) return;
    const under = document.elementFromPoint(up.clientX, up.clientY);
    const control = under?.closest<HTMLElement>('button, a, label, input');
    if (!control) return;
    dropClick();
    if (control instanceof HTMLInputElement) control.focus();
    control.click();
  };
  window.addEventListener('pointerup', lifted, options);
  window.addEventListener('pointercancel', lifted, options);
}

/** Other browsers do send the click, sometimes to the button itself, which has had it by now. */
function dropClick(): void {
  const over = new AbortController();
  const options = { capture: true, signal: over.signal };
  const done = () => {
    over.abort();
  };
  window.addEventListener(
    'click',
    (event) => {
      // The one passed on comes from here, not from the browser.
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      done();
    },
    options,
  );
  // The next tap, or a key, is its own. So is a screen reader's click, which can come with neither.
  window.addEventListener('pointerdown', done, options);
  window.addEventListener('keydown', done, options);
  setTimeout(done, 500);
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
