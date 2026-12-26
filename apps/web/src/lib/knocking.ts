import { useEffect } from 'preact/hooks';
import { knock } from '../store';

/** What a tap is for something else on: a control, the space between the keys, or the menu. */
const NOT_TABLE = 'button:not(.word-input), a, input, dialog, .controls, .game-menu';

/** On two phones, a tap on the tiles or any empty space knocks for the partner, right where it lands. */
export function useKnocking(): void {
  useEffect(() => {
    // Safari on iPhone only sends a tap on plain page to an element that listens for it.
    const table = document.querySelector('main');
    if (!table) return;
    // A tap beside an open menu, or one that points the keys at the other word, isn't a knock.
    // By the click, the keys have moved, so this looks as the finger goes down.
    let taken = false;
    const onDown = (event: PointerEvent) => {
      const on = event.target instanceof Element ? event.target : null;
      taken =
        document.querySelector('.game-menu-panel, dialog[open]') !== null ||
        on?.closest('.word-input[aria-pressed="false"]') != null;
    };
    const onClick = (event: MouseEvent) => {
      // Enter on a focused row comes as a click with no tap behind it.
      if (event.detail === 0) return;
      const on = event.target instanceof Element ? event.target : null;
      if (taken || !on || on.closest(NOT_TABLE)) return;
      knock((event.clientX / window.innerWidth) * 100, (event.clientY / window.innerHeight) * 100);
    };
    document.addEventListener('pointerdown', onDown, true);
    table.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      table.removeEventListener('click', onClick);
    };
  }, []);
}
