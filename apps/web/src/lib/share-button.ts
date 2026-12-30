import { inAppBrowser } from './inapp';

/**
 * Where an iPhone or iPad's browser keeps Share, which is the way to Add to
 * Home Screen. A page can't tell which of Safari's three tab layouts is on, so
 * the first two are for Compact, the one new phones come with. In the others,
 * Share is a button in plain sight.
 */
export type ShareButton =
  /** Safari 27: under the three lines at the left of the address. */
  | 'page-menu'
  /** Safari 26: under the three dots to the right of the address. */
  | 'more'
  /** Safari 18 and older on an iPhone: in the bar at the bottom. */
  | 'bottom'
  /** Safari on an iPad: in the bar at the top. */
  | 'top'
  /** Chrome: at the right of the address. */
  | 'address'
  /** Any other browser: in its menu, wherever that is. */
  | 'menu';

/** Reads the version after `Version/`: Safari's "iPhone OS" number stopped at 18. */
export function shareButton(userAgent: string): ShareButton {
  if (userAgent.includes('CriOS/')) return 'address';
  const version = Number(/ Version\/(\d+)/.exec(userAgent)?.[1] ?? 0);
  const other = /FxiOS|EdgiOS|DuckDuckGo|OPT\/|OPiOS/.test(userAgent);
  if (!version || other || inAppBrowser(userAgent)) return 'menu';
  // An iPad asks for desktop sites, so it says it's a Mac.
  if (!userAgent.includes('iPhone')) return 'top';
  if (version >= 27) return 'page-menu';
  return version === 26 ? 'more' : 'bottom';
}
