/**
 * Light or dark. By default the game follows the phone; the menu can pin
 * either one. The choice stays on this phone only.
 *
 * public/theme.js applies the saved choice before the first paint, with the
 * same rules as `applyTheme` here; keep the two in step.
 */

import { signal } from '@preact/signals';
import { recolor } from './transition';

export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = '2down:theme';
const BAR = { light: '#f7f3ea', dark: '#1a1917' } as const;

function load(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

/** The theme picked in the menu. */
export const themeChoice = signal<ThemeChoice>(load());

const systemDark = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

/** The colors on the page, or on their way there. public/theme.js set the first ones. */
let shown = typeof document === 'undefined' ? undefined : document.documentElement.dataset.theme;

/**
 * Puts `choice` on the page: the colors, form controls and the browser's bar.
 * The new colors open out from `from`, the option tapped, or else fade in.
 */
export function applyTheme(choice: ThemeChoice = themeChoice.value, from?: HTMLElement): void {
  const dark = choice === 'dark' || (choice === 'system' && systemDark());
  const theme = dark ? 'dark' : 'light';
  if (theme === shown) return;
  shown = theme;
  recolor(() => {
    document.documentElement.dataset.theme = theme;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = BAR[theme];
    }
  }, from);
}

export function setTheme(choice: ThemeChoice, from?: HTMLElement): void {
  themeChoice.value = choice;
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
  applyTheme(choice, from);
}

/** Applies the saved choice and follows the phone when it switches between light and dark. */
export function watchTheme(): void {
  applyTheme();
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeChoice.value === 'system') applyTheme();
  });
}
