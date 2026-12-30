import { useLayoutEffect, useRef } from 'preact/hooks';

/**
 * A real keyboard, for any game: letters add, Backspace takes the last back,
 * Enter plays. A button marked `data-line` is a line of slots to type into, so
 * Enter on it plays too. 2 Down's own is `useTyping`.
 */
export function useHardwareKeys(actions: {
  letter: (letter: string) => void;
  back: () => void;
  enter: () => void;
}): void {
  const actionsRef = useRef(actions);
  useLayoutEffect(() => {
    actionsRef.current = actions;
  });
  // Listen before the screen paints, so no keystroke lands between the two.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select')) return;
      // A sheet covers the game, so the keys aren't the game's while it's up.
      if (document.querySelector('dialog[open]')) return;
      // Enter on a button presses it, except on a line of slots, where it plays the word.
      const onControl = target?.closest('button:not([data-line]), a') != null;
      if (/^[a-z]$/i.test(event.key)) actionsRef.current.letter(event.key);
      else if (event.key === 'Backspace') actionsRef.current.back();
      else if (event.key === 'Enter' && !onControl) actionsRef.current.enter();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
