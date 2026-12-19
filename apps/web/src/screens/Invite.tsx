import { InviteLink } from '../components/InviteLink';
import { ShortCode } from '../components/ShortCode';
import { useFocusOnMount } from '../lib/focus';
import { busy, goToStart, makeInvite, names, notice, seat, team } from '../store';

/**
 * Waiting for the partner to open the link. This phone is already in today's
 * game room, so the moment they join, the game opens on its own.
 */
export function InviteScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const t = team.value;
  if (!t) return null;

  return (
    <main class="screen setup">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {t.practice ? 'Invite someone to practice' : 'Invite your partner'}
      </h1>
      {t.invite ? (
        <>
          <p class="lede">
            {t.practice
              ? 'Send them this link. It works once, for a day, and only for this game.'
              : 'Send them this link. It works once, for a day.'}
          </p>
          <InviteLink code={t.invite} from={names.value[seat.value]} />
          <ShortCode />
          <p class="muted" role="status">
            Waiting for them to join…
          </p>
        </>
      ) : (
        <>
          <p class="lede">Your last link has expired.</p>
          <button
            type="button"
            class="button button--primary button--wide"
            disabled={busy.value}
            onClick={() => void makeInvite()}
          >
            Make a new link
          </button>
        </>
      )}
      {notice.value && (
        <p class="status status--error" role="alert">
          {notice.value}
        </p>
      )}
    </main>
  );
}
