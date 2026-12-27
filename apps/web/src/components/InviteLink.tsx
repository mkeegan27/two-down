import { useState } from 'preact/hooks';
import type { TeamInfo } from '@two-down/game';
import { canShare, copyInviteLink, inviteLink, sendInvite } from '../lib/invite';

/**
 * Sends a join link: with the phone's share sheet, which has Copy in it, or
 * where there isn't one, with the link in full to check, select or copy.
 */
export function InviteLink({ t, code }: { t: TeamInfo; code: string }) {
  const link = inviteLink(t, code);
  const [copied, setCopied] = useState(false);
  async function copy() {
    setCopied(await copyInviteLink(t));
  }

  if (canShare()) {
    return (
      <button
        type="button"
        class="button button--primary button--big button--wide"
        onClick={() => void sendInvite(t)}
      >
        Share link
      </button>
    );
  }
  return (
    <div class="invite-link">
      <p class="invite-link-url">{link}</p>
      <button
        type="button"
        class="button button--primary button--big button--wide"
        onClick={() => void copy()}
      >
        {copied ? 'Copied' : 'Copy link'}
      </button>
      <p class="visually-hidden" role="status">
        {copied ? 'Link copied.' : ''}
      </p>
    </div>
  );
}
