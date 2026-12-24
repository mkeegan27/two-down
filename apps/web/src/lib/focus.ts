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
