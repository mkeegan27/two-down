import type { TeamInfo } from '@two-down/game';
import { useState } from 'preact/hooks';
import { NotifyLink } from '../components/Notify';
import { TileRow } from '../components/TileRow';
import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { canShare } from '../lib/invite';
import {
  busy,
  cancelInvite,
  copyLink,
  goToStart,
  inviteSent,
  makeInvite,
  notice,
  sendAgain,
  startSolo,
} from '../store';

/**
 * The invite is out with a hint in it. This phone is already in the game
 * room, so the moment the friend joins, the game opens on its own.
 */
export function HintWaiting({ t, hint }: { t: TeamInfo; hint: NonNullable<TeamInfo['hint']> }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [cancelling, setCancelling] = useState(false);
  const sent = inviteSent.value;
  const again = canShare() ? 'Send it again' : 'Copy it again';
  const first = canShare() ? 'Send to a friend' : 'Copy the invite';

  const send = (
    <button
      type="button"
      class={`button ${sent ? '' : 'button--primary '}button--big`}
      disabled={busy.value}
      onClick={() => void (t.invite ? sendAgain() : makeInvite())}
    >
      {!t.invite ? 'Make a new link' : sent ? again : first}
    </button>
  );
  const solo = (
    <button
      type="button"
      class={`button ${sent ? 'button--primary ' : ''}button--big`}
      onClick={startSolo}
    >
      Try a round on your own
    </button>
  );

  return (
    <main class="screen setup">
      <BackButton onClick={goToStart} />
      <div class="first-intro hint-waiting">
        <TileRow word={hint.word} colors={hint.colors} label="Your hint" />
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {!t.invite
            ? 'Your link has expired'
            : !sent
              ? 'Your hint is ready to send'
              : sent === 'shared'
                ? 'Your hint is on its way'
                : 'Copied. Now send it'}
        </h1>
        <p class="muted" role="status">
          {t.invite
            ? 'It’s their turn as soon as they open the link. You can close this and come back.'
            : 'Your hint is still here. Make a new link to send it.'}
        </p>
      </div>
      <div class="first-actions">
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        {cancelling ? (
          <div class="confirm" role="group" aria-labelledby="cancel-question">
            <p id="cancel-question">Cancel this invite? The link will stop working.</p>
            <div class="actions">
              <button
                type="button"
                class="button button--quiet"
                onClick={() => {
                  setCancelling(false);
                }}
              >
                Keep it
              </button>
              <button
                type="button"
                class="button button--primary"
                disabled={busy.value}
                onClick={() => void cancelInvite()}
              >
                Cancel invite
              </button>
            </div>
          </div>
        ) : (
          <>
            {sent ? [solo, send] : [send, solo]}
            {t.invite && (
              <button type="button" class="button button--big" onClick={() => void copyLink()}>
                Copy just the link
              </button>
            )}
            {sent && <NotifyLink />}
            <button
              type="button"
              class="button button--text"
              onClick={() => {
                setCancelling(true);
              }}
            >
              Cancel this invite
            </button>
          </>
        )}
      </div>
    </main>
  );
}
