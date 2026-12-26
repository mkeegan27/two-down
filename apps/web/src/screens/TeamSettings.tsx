import { partnerOf, type Seat, type TeamInfo } from '@two-down/game';
import { useState } from 'preact/hooks';
import { AppCode } from '../components/AppCode';
import { InviteLink } from '../components/InviteLink';
import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { openInviteLabels } from '../lib/invite-labels';
import { busy, goToStart, leave, makeInvite, notice, teams } from '../store';

/**
 * Your teams: for each, who's on it, a link to move your partner to a new
 * phone, and a way to leave, which deletes what the team knows about you. Your saved partner comes first.
 * Your own new phone needs a link from your partner, made here on theirs.
 */
export function TeamSettingsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const all = teams.value ?? [];
  const several = all.length > 1;
  const invites = openInviteLabels(all);

  return (
    <main class="screen setup">
      <BackButton onClick={goToStart} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {several ? 'Your teams' : 'Your team'}
      </h1>
      {all.map((t, i) => (
        <TeamSection
          key={t.id}
          t={t}
          heading={several ? sectionTitle(t, i === 0, invites.get(t.id)) : null}
        />
      ))}
      {all.length === 0 && <p class="lede">This phone isn’t on a team.</p>}
      {all.length > 0 && <AppCode />}
      {notice.value && (
        <p class="status status--error" role="alert">
          {notice.value}
        </p>
      )}
    </main>
  );
}

function sectionTitle(t: TeamInfo, saved: boolean, invite: string | undefined): string {
  const name = t.names[partnerOf(t.seat)];
  const who = name ? `With ${name}` : (invite ?? 'Waiting for a partner');
  return saved ? `${who} (saved partner)` : who;
}

function TeamSection({ t, heading }: { t: TeamInfo; heading: string | null }) {
  const [leaving, setLeaving] = useState(false);
  const me = t.seat;
  const partnerName = t.names[partnerOf(me)];
  // Only an invite with a hint in it is sure to be nobody's yet: a team a partner left has no hint.
  const cancelsInvite = !partnerName && !!t.invite && !!t.hint;
  const id = `team-${t.id}`;
  // Under a team's own heading, a level down; alone on the screen, right under the h1.
  const Label = heading ? 'h3' : 'h2';

  return (
    <section class="team-section" aria-labelledby={heading ? id : undefined}>
      {heading && (
        <h2 id={id} class="section-title">
          {heading}
        </h2>
      )}
      <ul class="team-list">
        {([1, 2] as Seat[]).map((s) => (
          <li key={s} class={`seat-mark seat-mark--${s}`}>
            {t.names[s] ?? 'Waiting for your partner'}
            {s === me && <span class="muted"> (this phone)</span>}
          </li>
        ))}
      </ul>

      <div class="invite-link">
        <Label class="section-label">
          {partnerName ? `${partnerName} has a new phone?` : 'Invite your partner'}
        </Label>
        {t.invite ? (
          <InviteLink t={t} code={t.invite} />
        ) : (
          <button
            type="button"
            class="button button--wide"
            disabled={busy.value}
            onClick={() => void makeInvite(t.id)}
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
      </div>

      {leaving ? (
        <div class="confirm" role="group" aria-labelledby={`${id}-leave`}>
          <p id={`${id}-leave`}>
            {cancelsInvite
              ? 'Cancel this invite? The link will stop working.'
              : partnerName
                ? `Leave this team? We’ll delete your name from it. ${partnerName} keeps your games together, and can send a link to bring you back.`
                : 'Leave this team? Nobody else is on it, so we’ll delete it and its games for good.'}
          </p>
          <div class="actions">
            <button
              type="button"
              class="button button--quiet"
              onClick={() => {
                setLeaving(false);
              }}
            >
              {cancelsInvite ? 'Keep it' : 'Stay'}
            </button>
            <button
              type="button"
              class="button button--primary"
              disabled={busy.value}
              onClick={() => void leave(t.id)}
            >
              {cancelsInvite ? 'Cancel invite' : 'Leave'}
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
          {cancelsInvite ? 'Cancel this invite' : 'Leave this team'}
        </button>
      )}
    </section>
  );
}
