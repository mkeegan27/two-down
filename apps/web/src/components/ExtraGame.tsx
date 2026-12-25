import { partnerOf, type TeamInfo } from '@two-down/game';
import { UpdatesSignUp } from './UpdatesSignUp';

/** Shown once a pair has played every extra game there is for them: that, and the email sign-up. */
export function ExtraGame({ t }: { t: TeamInfo | null | undefined }) {
  if (!t?.extra || hasExtra(t)) return null;
  return (
    <section class="yesterday" aria-labelledby="extra-title">
      <div>
        <h2 id="extra-title" class="yesterday-title">
          Extra games with {t.names[partnerOf(t.seat)] ?? 'your partner'}
        </h2>
        <p class="muted small">You’ve played them all.</p>
      </div>
      <UpdatesSignUp />
    </section>
  );
}

/** Whether the pair has an extra game to play: one that's going, or one left to start. */
export function hasExtra(t: TeamInfo | null | undefined): boolean {
  return !!t?.extra && (t.extra.open !== null || t.extra.left > 0);
}
