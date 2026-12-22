import { partnerOf, type TeamInfo } from '@two-down/game';
import { useState } from 'preact/hooks';
import { sendPlayLink } from '../lib/nudge';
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

  async function send(to: TeamInfo) {
    const result = await sendPlayLink(to, `${me} is ready for today’s 2 Down.`);
    if (result === 'copied') {
      setCopied(true);
      announce(`Link copied. Send it to ${them}.`);
    } else if (result === 'failed') announce('Couldn’t copy the link.');
  }

  return (
    <button type="button" class="button menu-item" onClick={() => void send(t)}>
      {copied ? 'Link copied' : `Invite ${them} to play`}
    </button>
  );
}
