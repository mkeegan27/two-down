import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

/** What a tap is for something else on: a control, the space between the keys, or the menu. */
const NOT_TABLE = 'button:not([data-line]), a, input, dialog, .controls, .game-menu';

const spot = (event: MouseEvent) =>
  [(event.clientX / window.innerWidth) * 100, (event.clientY / window.innerHeight) * 100] as const;

/**
 * On two phones, a tap on the tiles or any empty space knocks, right where it lands, in percent
 * of the screen. `touch` is the finger going down, when the tiles here move, like the keys. `tap`
 * is once it's a whole tap, for the partner to hear. A button marked `data-line` counts as tiles
 * while it's the one being typed into (`aria-pressed`).
 */
export function useKnocking(actions: {
  touch: (x: number, y: number) => void;
  tap: (x: number, y: number) => void;
}): void {
  const actionsRef = useRef(actions);
  useLayoutEffect(() => {
    actionsRef.current = actions;
  });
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
        on?.closest('[data-line][aria-pressed="false"]') != null;
      if (taken || event.button !== 0 || !on || !table.contains(on) || on.closest(NOT_TABLE))
        return;
      actionsRef.current.touch(...spot(event));
    };
    const onClick = (event: MouseEvent) => {
      // Enter on a focused row comes as a click with no tap behind it.
      if (event.detail === 0) return;
      const on = event.target instanceof Element ? event.target : null;
      if (taken || !on || on.closest(NOT_TABLE)) return;
      actionsRef.current.tap(...spot(event));
    };
    document.addEventListener('pointerdown', onDown, true);
    table.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      table.removeEventListener('click', onClick);
    };
  }, []);
}
