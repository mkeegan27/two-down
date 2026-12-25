import { batch, signal } from '@preact/signals';

/** The address of the lab page on screen. The lab's pages swap in place, without a reload. */
export const path = signal(location.pathname);

/** Whether that page's game is over, and showing how it went. */
export const over = signal(false);

/** Which screen the lab is on, so that one can dissolve into the next. */
export const labPlace = () => `${path.value}${over.value ? ' over' : ''}`;

function arrive(): void {
  batch(() => {
    over.value = false;
    path.value = location.pathname;
  });
}

window.addEventListener('popstate', arrive);

/** Opens another lab page. */
export function go(to: string): void {
  history.pushState(null, '', to);
  arrive();
}
