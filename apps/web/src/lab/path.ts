import { signal } from '@preact/signals';

/** The address of the lab page on screen. The lab's pages swap in place, without a reload. */
export const path = signal(location.pathname);

window.addEventListener('popstate', () => {
  path.value = location.pathname;
});

/** Opens another lab page. */
export function go(to: string): void {
  history.pushState(null, '', to);
  path.value = location.pathname;
}
