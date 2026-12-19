import { partnerOf, type TeamInfo } from '@two-down/game';
import { useState } from 'preact/hooks';
import { playLink } from '../lib/api';
import { announce, partnerJoined, team } from '../store';

/**
 * "Invite Sam to play": a link for a partner who's already on your team. It
 * opens straight into today's game on their phone, rather than a join link,
 * which would move their seat. Shares where the phone can, copies where it can't.
 */
export function NudgePartner({ of }: { of?: TeamInfo | null | undefined }) {
  const [copied, setCopied] = useState(false);
  const t = of === undefined ? team.value : of;
  // A practice game's partner comes back through the practice screen, not a play link.
  if (!t || !partnerJoined(t) || t.practice) return null;
  const me = t.names[t.seat] ?? '';
  const them = t.names[partnerOf(t.seat)] ?? 'your partner';
  const link = playLink(t.id);

  async function send() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '2 Down',
          text: `${me} is ready for today’s 2 Down.`,
          url: link,
        });
        return;
      } catch (error) {
        // Closing the share sheet isn't a failure.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      announce(`Link copied. Send it to ${them}.`);
    } catch {
      announce('Couldn’t copy the link.');
    }
  }

  return (
    <button type="button" class="button menu-item" onClick={() => void send()}>
      {copied ? 'Link copied' : `Invite ${them} to play`}
    </button>
  );
}
