import {
  currentSeat,
  EXTRA_LENGTH,
  FREE_EXTRAS,
  partnerOf,
  type PlayerView,
  type TeamInfo,
} from '@two-down/game';
import { busy, playExtra } from '../store';
import { UpdatesSignUp } from './UpdatesSignUp';

/**
 * A quiet row offering another game with the same partner, on 6-letter words
 * the daily never uses. It stays once they've played them all, to say so
 * and to offer the email sign-up.
 */
export function ExtraGame({
  t,
  view,
}: {
  t: TeamInfo | null | undefined;
  /** The one that's going, as this phone sees it, where that's known. */
  view?: PlayerView | null | undefined;
}) {
  if (!t?.extra) return null;
  const { open, left } = t.extra;
  const them = t.names[partnerOf(t.seat)] ?? 'your partner';

  let line: string;
  if (open !== null)
    line = view ? whoseTurn(view, them) : `Game ${open} of ${FREE_EXTRAS} is open.`;
  else if (left > 0) line = `${EXTRA_LENGTH} letters each. ${left} of ${FREE_EXTRAS} left.`;
  else line = `You’ve played all ${FREE_EXTRAS}.`;

  return (
    <section class="yesterday" aria-labelledby="extra-title">
      <div>
        <h2 id="extra-title" class="yesterday-title">
          Extra games with {them}
        </h2>
        <p class="muted small">{line}</p>
      </div>
      {open !== null || left > 0 ? (
        <button
          type="button"
          class="button"
          aria-label={open !== null ? 'Continue the extra game' : 'Play an extra game'}
          disabled={busy.value}
          onClick={() => void playExtra(t.id)}
        >
          {open !== null ? 'Continue' : 'Play'}
        </button>
      ) : (
        <UpdatesSignUp />
      )}
    </section>
  );
}

function whoseTurn(view: PlayerView, them: string): string {
  return currentSeat(view) === view.seat ? 'Your turn.' : `${them}’s turn.`;
}
