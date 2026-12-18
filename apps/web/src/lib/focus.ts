import { useEffect, useRef } from 'preact/hooks';

/**
 * Moves focus to an element when a screen opens, so a screen reader starts at
 * the new screen's heading instead of a control that's gone. Give the element
 * `tabIndex={-1}`. Only screen changes move focus; nothing else does.
 */
export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
