/**
 * Spots an app's built-in browser (Reddit's, Instagram's and so on) from the
 * user agent. Those keep their own cookies, so a seat taken there isn't there
 * when the link is next opened in Safari or Chrome.
 *
 * It can't see everything: on an iPhone, an app that shows pages in Apple's
 * Safari view sends exactly Safari's user agent.
 */

export interface InApp {
  /** The app, when it says which one it is. */
  app: string | null;
  /** The browser to move to. */
  browser: 'Safari' | 'Chrome';
}

const APPS: readonly [string, RegExp][] = [
  ['Reddit', /\bReddit\//i],
  ['Threads', /\bBarcelona\b/],
  ['Instagram', /\bInstagram\b/i],
  ['Messenger', /\bFBAN\/Messenger|\bFB_IAB\/(MESSENGER|Orca)/i],
  ['Facebook', /\bFBAN\b|\bFBAV\b|\bFB_IAB\b/],
  ['TikTok', /musical_ly|Bytedance|\bTikTok\b/i],
  ['Snapchat', /\bSnapchat\b/i],
  ['LinkedIn', /\bLinkedInApp\b/],
  ['X', /\bTwitter/i],
  ['WhatsApp', /\b(WAiOS|WA4A)\//],
  ['Google', /\bGSA\//],
  ['LINE', /\bLine\//],
  ['WeChat', /MicroMessenger/i],
];

/** Null in a browser of its own, including a home screen app. */
export function inAppBrowser(userAgent: string, standalone = false): InApp | null {
  const apple = /iPhone|iPad|iPod/.test(userAgent);
  const app = APPS.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? null;
  // Unnamed web views: Android marks them "wv"; on iOS they leave out "Safari/".
  const webView = apple
    ? !standalone && !userAgent.includes('Safari/')
    : /Android.*; wv\)/.test(userAgent);
  return app || webView ? { app, browser: apple ? 'Safari' : 'Chrome' } : null;
}
