import { useState } from 'preact/hooks';
import { joinLink } from '../lib/api';

/**
 * A join link: shown in full so it can be checked and selected, with a Share
 * button where the phone has a share sheet and Copy where it doesn't.
 */
export function InviteLink({ code, from }: { code: string; from: string }) {
  const link = joinLink(code);
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === 'function';

  async function share() {
    try {
      await navigator.share({
        title: '2 Down',
        text: `${from} wants to play 2 Down with you.`,
        url: link,
      });
    } catch {
      // Closed the share sheet; nothing to do.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div class="invite-link">
      <p class="invite-link-url">{link}</p>
      {canShare ? (
        <button
          type="button"
          class="button button--primary button--wide"
          onClick={() => void share()}
        >
          Share link
        </button>
      ) : (
        <button
          type="button"
          class="button button--primary button--wide"
          onClick={() => void copy()}
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
      )}
      <p class="visually-hidden" role="status">
        {copied ? 'Link copied.' : ''}
      </p>
    </div>
  );
}
