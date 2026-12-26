import { useLayoutEffect, useRef } from 'preact/hooks';
import { backspace, submitMode, typeLetter } from '../store';

/**
 * On a keyboard, typing goes to whichever word the keys point at: letters
 * add, Backspace takes the last back, Enter plays it.
 */
export function useTyping(submit: () => void = submitMode) {
  const submitRef = useRef(submit);
  useLayoutEffect(() => {
    submitRef.current = submit;
  });
  // Listen before the screen paints, so no keystroke lands between the two.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select')) return;
      // A sheet covers the game, so the keys aren't the game's while it's up.
      if (document.querySelector('dialog[open]')) return;
      // Enter on a button presses it, except on a row of slots, where it plays the word.
      const onControl = target?.closest('button:not(.word-input), a') != null;
      if (/^[a-z]$/i.test(event.key)) typeLetter(event.key);
      else if (event.key === 'Backspace') backspace();
      else if (event.key === 'Enter' && !onControl) submitRef.current();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
