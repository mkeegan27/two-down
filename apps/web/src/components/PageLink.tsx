import type { ComponentChildren } from 'preact';
import { openPage, type Page } from '../store';

/** A link to About or Privacy. A plain tap stays in the app, so the screen dissolves into it. */
export function PageLink({
  page,
  class: className,
  children,
}: {
  page: Page;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <a
      class={className}
      href={`/${page}`}
      onClick={(e) => {
        // Opening it in a new tab or window is still the browser's to do.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openPage(page);
      }}
    >
      {children}
    </a>
  );
}
