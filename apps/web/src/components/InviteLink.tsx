import { useState } from 'preact/hooks';
import type { TeamInfo } from '@two-down/game';
import { joinLink } from '../lib/api';
import { canShare, copyInviteLink, sendInvite } from '../lib/invite';

/**
 * A join link: shown in full so it can be checked and selected, with Copy for
 * just the link, and Share where the phone has a share sheet.
 */
export function InviteLink({ t, code }: { t: TeamInfo; code: string }) {
  const link = joinLink(code);
  const [copied, setCopied] = useState(false);
  async function copy() {
    setCopied(await copyInviteLink(t));
  }

  return (
    <div class="invite-link">
      <p class="invite-link-url">{link}</p>
      {canShare() && (
        <button
          type="button"
          class="button button--primary button--wide"
          onClick={() => void sendInvite(t)}
        >
          Share link
        </button>
      )}
      <button
        type="button"
        class={`button ${canShare() ? '' : 'button--primary '}button--wide`}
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
