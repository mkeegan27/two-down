import { partnerOf, type Seat } from '@two-down/game';
import { useState } from 'preact/hooks';
import { InviteLink } from '../components/InviteLink';
import { useFocusOnMount } from '../lib/focus';
import { busy, goToStart, leave, makeInvite, notice, team } from '../store';

/**
 * Your team: who's on it, a link to move your partner to a new phone, and a
 * way to take this phone off the team. Your own new phone needs a link from
 * your partner, made here on theirs.
 */
export function TeamSettingsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [leaving, setLeaving] = useState(false);
  const t = team.value;
  if (!t) return null;
  const me = t.seat;
  const them = partnerOf(me);
  const partnerName = t.names[them];

  return (
    <main class="screen setup">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Your team
      </h1>
      <ul class="team-list">
        {([1, 2] as Seat[]).map((s) => (
          <li key={s} class={`seat-mark seat-mark--${s}`}>
            {t.names[s] ?? 'Waiting for your partner'}
            {s === me && <span class="muted"> (this phone)</span>}
          </li>
        ))}
      </ul>

      <section class="invite-link" aria-labelledby="move-title">
        <h2 id="move-title" class="section-label">
          {partnerName ? `${partnerName} has a new phone?` : 'Invite your partner'}
        </h2>
        {t.invite ? (
          <InviteLink code={t.invite} from={t.names[me] ?? ''} />
        ) : (
          <button
            type="button"
            class="button button--wide"
            disabled={busy.value}
            onClick={() => void makeInvite()}
          >
            Make a link for {partnerName ?? 'your partner'}
          </button>
        )}
        {partnerName && (
          <p class="muted small">
            The link moves {partnerName}’s seat to whichever phone opens it. Their old phone is
            signed out.
          </p>
        )}
      </section>

      {notice.value && (
        <p class="status status--error" role="alert">
          {notice.value}
        </p>
      )}

      {leaving ? (
        <div class="confirm" role="group" aria-labelledby="leave-question">
          <p id="leave-question">
            Take this phone off the team? {partnerName ?? 'Your partner'} can send a link to bring
            it back.
          </p>
          <div class="actions">
            <button
              type="button"
              class="button button--quiet"
              onClick={() => {
                setLeaving(false);
              }}
            >
              Stay
            </button>
            <button
              type="button"
              class="button button--primary"
              disabled={busy.value}
              onClick={() => void leave()}
            >
              Leave
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          class="button button--text"
          onClick={() => {
            setLeaving(true);
          }}
        >
          Leave this team on this phone
        </button>
      )}
    </main>
  );
}
