import { useState } from 'preact/hooks';
import { canShare } from '../lib/invite';
import { sendPlayLink, turnText } from '../lib/nudge';
import {
  announce,
  extraNumber,
  finishingYesterday,
  lastTurn,
  partnerNotified,
  partnerOnline,
  practicing,
  team,
  viewDate,
} from '../store';

/**
 * Where the Play button goes while it's the partner's turn. If they aren't
 * looking and haven't had a notification, it texts them instead.
 */
export function WaitingButton({ partner }: { partner: string }) {
  const [copied, setCopied] = useState(false);
  const t = team.value;
  const away = !partnerOnline.value;

  if (!t || !away || partnerNotified.value || practicing.value) {
    return (
      <button type="button" class="button button--primary controls-go" disabled>
        {!away
          ? `${partner} is playing…`
          : partnerNotified.value
            ? `${partner} was notified`
            : `Waiting for ${partner}`}
      </button>
    );
  }

  async function send(to: NonNullable<typeof t>) {
    const which =
      extraNumber.value !== null
        ? { extra: extraNumber.value }
        : finishingYesterday.value
          ? { day: viewDate.value }
          : {};
    const result = await sendPlayLink(to, turnText(lastTurn.value, to.seat), which);
    if (result === 'copied') {
      setCopied(true);
      announce(`Link copied. Send it to ${partner}.`);
    } else if (result === 'failed') announce('Couldn’t copy the link.');
  }

  return (
    <button type="button" class="button button--primary controls-go" onClick={() => void send(t)}>
      {canShare() ? `Text ${partner}` : copied ? 'Link copied' : `Copy link for ${partner}`}
    </button>
  );
}
