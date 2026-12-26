import { invitePartnerBack } from '../store';

/** The end of the results once the partner has left the team, in place of what's next for the two of you. */
export function PartnerLeft({ name }: { name: string }) {
  return (
    <section class="next-puzzle" aria-labelledby="left-title">
      <div>
        <h2 id="left-title" class="next-puzzle-title">
          {name} left the team
        </h2>
        <p class="muted small">Your games are still here if they come back.</p>
      </div>
      <button type="button" class="button button--wide" onClick={invitePartnerBack}>
        Invite {name} back
      </button>
    </section>
  );
}
