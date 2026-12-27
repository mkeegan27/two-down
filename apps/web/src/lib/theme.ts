/**
 * Light or dark, and what the blocks are made of. By default the game follows
 * the phone, with plain blocks; the menu can pin either theme, and turn the
 * blocks to carved wood. The choices stay on this phone only.
 *
 * public/theme.js applies the saved choices before the first paint, with the
 * same rules as here; keep the two in step.
 */

import { signal } from '@preact/signals';
import fine from '@two-down/ui/wood/fine.webp';
import grain from '@two-down/ui/wood/grain.webp';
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

export type BlocksChoice = 'plain' | 'wood';

const BLOCKS_KEY = '2down:blocks';

/** What the blocks are made of. public/theme.js put the saved choice on the page. */
export const blocksChoice = signal<BlocksChoice>(
  typeof document !== 'undefined' && document.documentElement.dataset.blocks === 'wood'
    ? 'wood'
    : 'plain',
);

/** Fetches the wood's grain, so it's there by the time wood is picked. */
export function readyWood(): void {
  for (const src of [grain, fine]) new Image().src = src;
}

/** Changes the blocks. Like a theme, the new ones open out from `from`, the option tapped. */
export function setBlocks(choice: BlocksChoice, from?: HTMLElement): void {
  if (choice === blocksChoice.value) return;
  blocksChoice.value = choice;
  try {
    if (choice === 'plain') localStorage.removeItem(BLOCKS_KEY);
    else localStorage.setItem(BLOCKS_KEY, choice);
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
  recolor(() => {
    const root = document.documentElement;
    if (choice === 'plain') delete root.dataset.blocks;
    else root.dataset.blocks = choice;
  }, from);
}

/** Applies the saved choice and follows the phone when it switches between light and dark. */
export function watchTheme(): void {
  applyTheme();
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeChoice.value === 'system') applyTheme();
  });
}
