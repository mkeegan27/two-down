import { batch, signal } from '@preact/signals';
import { goToStart, screen } from '../store';

/** Whether the address is one of the lab's: Down to one, or an experiment. */
export const inLab = () => /^\/(down-to-one|lab)(\/|$)/.test(location.pathname);

/** The address of the lab page on screen. The lab's pages swap in place, without a reload. */
export const path = signal(location.pathname);

/** Whether that page's game is over, and showing how it went. */
export const over = signal(false);

/** Which screen the lab is on, so that one can dissolve into the next. */
export const labPlace = () => `${path.value}${over.value ? ' over' : ''}`;

function arrive(): void {
  if (!inLab()) return;
  batch(() => {
    over.value = false;
    path.value = location.pathname;
  });
}

window.addEventListener('popstate', arrive);

/** Opens another lab page. `state` is kept with its place in the browser's history. */
export function go(to: string, state: unknown = null): void {
  history.pushState(state, '', to);
  arrive();
}

/** Back to the start screen, which is a new page if this one was opened by its address. */
export function goHome(): void {
  if (screen.value === 'lab') goToStart();
  else location.assign('/');
}
