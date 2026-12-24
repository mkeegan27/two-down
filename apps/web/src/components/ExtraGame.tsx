import {
  currentSeat,
  EXTRA_LENGTH,
  partnerOf,
  type PlayerView,
  type TeamInfo,
} from '@two-down/game';
import { playExtra } from '../store';
import { GoButton } from './GoButton';
import { UpdatesSignUp } from './UpdatesSignUp';

/**
 * A quiet row offering another game with the same partner, on 6-letter words
 * the daily never uses. It stays once they've played them all, to say so
 * and to offer the email sign-up. With `lead`, while there's one to play, it's
 * a card with the page's main button instead.
 */
export function ExtraGame({
  t,
  view,
  lead = false,
}: {
  t: TeamInfo | null | undefined;
  /** The one that's going, as this phone sees it, where that's known. */
  view?: PlayerView | null | undefined;
  /** Whether it's the next thing to do here: on the start screen, once today's is over. */
  lead?: boolean;
}) {
  if (!t?.extra) return null;
  const { open, left } = t.extra;
  const them = t.names[partnerOf(t.seat)] ?? 'your partner';

  // No count of what’s left, so they don’t feel like a limited resource.
  let line: string;
  if (open !== null) line = view ? whoseTurn(view, them) : 'You have one going.';
  else if (left > 0) line = `${EXTRA_LENGTH} letters each`;
  else line = 'You’ve played them all.';

  const playable = hasExtra(t);
  const main = lead && playable;
  const action = open !== null ? 'Continue the extra game' : 'Play an extra game';

  return (
    <section class={main ? 'extra-card' : 'yesterday'} aria-labelledby="extra-title">
      <div>
        <h2 id="extra-title" class="yesterday-title">
          Extra games with {them}
        </h2>
        <p class="muted small">{line}</p>
      </div>
      {playable ? (
        <GoButton
          class={main ? 'button button--primary button--big' : 'button'}
          {...(main ? { doing: 'Opening the extra game' } : { label: action })}
          onClick={() => void playExtra(t.id)}
        >
          {main ? action : open !== null ? 'Continue' : 'Play'}
        </GoButton>
      ) : (
        <UpdatesSignUp />
      )}
    </section>
  );
}

/** Whether the pair has an extra game to play: one that's going, or one left to start. */
export function hasExtra(t: TeamInfo | null | undefined): boolean {
  return !!t?.extra && (t.extra.open !== null || t.extra.left > 0);
}

function whoseTurn(view: PlayerView, them: string): string {
  return currentSeat(view) === view.seat ? 'Your turn.' : `${them}’s turn.`;
}
