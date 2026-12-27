import { partnerOf, type TeamInfo } from '@two-down/game';
import { useState } from 'preact/hooks';
import { isBot } from '../lib/bot';
import { sendPlayLink } from '../lib/nudge';
import { announce, extraNumber, inviteGame, partnerJoined, team } from '../store';

/**
 * "Invite Sam to play": a link for a partner who's already on your team. It
 * opens straight into today's game (or the extra one being played) on their phone, rather than a join link,
 * which would move their seat. Shares where the phone can, copies where it can't.
 */
export function NudgePartner({ of }: { of?: TeamInfo | null | undefined }) {
  const [copied, setCopied] = useState(false);
  const t = of === undefined ? team.value : of;
  // A practice game's partner comes back through the practice screen, not a play link, and the
  // bot is always there.
  if (!t || !partnerJoined(t) || t.practice || isBot(t)) return null;
  const me = t.names[t.seat] ?? '';
  // From inside an extra game, the link goes to that one.
  const extra = of === undefined ? extraNumber.value : null;
  const them = t.names[partnerOf(t.seat)] ?? 'your partner';

  async function send(to: TeamInfo) {
    const text =
      extra === null || inviteGame.value
        ? `${me} is ready for today’s 2 Down.`
        : `${me} started an extra game of 2 Down.`;
    const result = await sendPlayLink(to, text, extra === null ? {} : { extra });
    if (result === 'copied') {
      setCopied(true);
      announce(`Link copied. Send it to ${them}.`);
    } else if (result === 'failed') announce('Couldn’t copy the link.');
  }

  return (
    <button type="button" class="button button--bare menu-item" onClick={() => void send(t)}>
      {copied ? 'Link copied' : `Invite ${them} to play`}
    </button>
  );
}
