import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

/**
 * Moves focus to an element when a screen opens, so a screen reader starts at
 * the new screen's heading instead of a control that's gone. Give the element
 * `tabIndex={-1}`. Only screen changes move focus; nothing else does. The page
 * goes to its top, so what sits above the heading, like Back, is in view too.
 */
export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  // Before the screen is first painted, so it's never seen partway down.
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  return ref;
}

/**
 * Keeps a screen reader or keyboard user's place when a move takes away the
 * control they just used, like Play once it's the partner's turn. If that
 * control is gone after a redraw, focus goes to the element with this ref, which
 * needs `tabIndex={-1}`. In any other redraw, focus stays where it is.
 */
export function useKeepFocus(ref: RefObject<HTMLElement | null>): void {
  const lastRef = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const note = (event: Event) => {
      lastRef.current = event.target instanceof Element ? event.target.closest('button') : null;
    };
    // Safari doesn't focus a button that's clicked, so clicks count too.
    window.addEventListener('focusin', note);
    window.addEventListener('click', note, true);
    return () => {
      window.removeEventListener('focusin', note);
      window.removeEventListener('click', note, true);
    };
  }, []);
  useLayoutEffect(() => {
    const last = lastRef.current;
    if (!last || last.isConnected) return;
    lastRef.current = null;
    const now: Element | null = document.activeElement;
    if (!now || now === document.body) ref.current?.focus({ preventScroll: true });
  });
}
