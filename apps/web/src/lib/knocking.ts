import { useEffect } from 'preact/hooks';
import { knock } from '../store';

/** What a tap is for something else on: a control, the space between the keys, or anything open on top. */
const NOT_TABLE = 'button, a, input, dialog, .controls, .game-menu';

/** On two phones, a tap on the open table knocks for the partner, right where it lands. */
export function useKnocking(): void {
  useEffect(() => {
    // Safari on iPhone only sends a tap on plain page to an element that listens for it.
    const table = document.querySelector('main');
    if (!table) return;
    // A tap that closes the menu isn't a knock, and the menu may be gone by the click.
    let covered = false;
    const onDown = () => {
      covered = document.querySelector('.game-menu-panel, dialog[open]') !== null;
    };
    const onClick = (event: MouseEvent) => {
      const on = event.target instanceof Element ? event.target : null;
      if (covered || !on || on.closest(NOT_TABLE)) return;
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
