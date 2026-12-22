import { useState } from 'preact/hooks';
import { inAppBrowser } from '../lib/inapp';

/**
 * Shown before you take a seat or start a game in an app's built-in browser:
 * what you'd lose by staying, and the link to take with you. It doesn't stop
 * you playing here.
 */
export function InAppWarning() {
  const [found] = useState(() =>
    inAppBrowser(
      navigator.userAgent,
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    ),
  );
  const [copied, setCopied] = useState<boolean>();
  if (!found) return null;
  const link = location.href;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <aside class="in-app" aria-labelledby="in-app-title">
      <h2 id="in-app-title" class="in-app-title">
        Open this in {found.browser}
      </h2>
      <p>
        You’re in {found.app ? `${found.app}’s` : 'an app’s'} browser. Your seat would be saved only
        here, and could be lost.
      </p>
      {copied === false && <p class="in-app-link">{link}</p>}
      <button type="button" class="button button--quiet button--wide" onClick={() => void copy()}>
        {copied ? 'Copied' : `Copy link for ${found.browser}`}
      </button>
      <p class="visually-hidden" role="status">
        {copied ? 'Link copied.' : copied === false ? 'Copy the link shown.' : ''}
      </p>
    </aside>
  );
}
