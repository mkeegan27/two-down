import { useEffect, useState } from 'preact/hooks';
import { canShare } from '../lib/invite';
import { sendPlayLink, turnText } from '../lib/nudge';
import { leaveNoFocus } from './Keys';
import {
  announce,
  extraNumber,
  knock,
  KNOCK_GAP_MS,
  lastTurn,
  partnerNotified,
  partnerOnline,
  practicing,
  team,
  viewDate,
} from '../store';

/** Knocks for a partner who's looking. A tap on the table does the same (`useKnocking`). */
function KnockButton({ partner }: { partner: string }) {
  // Says so for as long as the next one has to wait.
  const [knocked, setKnocked] = useState(false);
  useEffect(() => {
    if (!knocked) return;
    const timer = setTimeout(() => {
      setKnocked(false);
    }, KNOCK_GAP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [knocked]);
  return (
    <button
      type="button"
      class="button controls-go"
      onMouseDown={leaveNoFocus}
      onClick={() => {
        // From this side of the table: the tiles nearest the keys go first.
        if (knock(50, 100)) setKnocked(true);
      }}
    >
      {knocked ? 'Knock knock' : `${partner}’s here. Knock!`}
    </button>
  );
}

/**
 * Where the Play button goes while it's the partner's turn. While they're
 * looking, it knocks. If they aren't and haven't had a notification, it texts
 * them instead.
 */
export function WaitingButton({ partner }: { partner: string }) {
  const [copied, setCopied] = useState(false);
  const t = team.value;
  const away = !partnerOnline.value;

  if (t && !away) return <KnockButton partner={partner} />;
  if (!t || partnerNotified.value || practicing.value) {
    return (
      <button type="button" class="button button--primary controls-go" disabled>
        {partnerNotified.value ? `${partner} was notified` : `Waiting for ${partner}`}
      </button>
    );
  }

  async function send(to: NonNullable<typeof t>) {
    const which =
      extraNumber.value !== null ? { extra: extraNumber.value } : { day: viewDate.value };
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
