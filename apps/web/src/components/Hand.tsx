import { usedSlots } from '../lib/compose';
import { upper } from '../lib/describe';
import { addLetter, busy, draft } from '../store';

/**
 * The player's tiles, which work as their keyboard: tap one to add it to the
 * hint. A tile that's in the hint leaves a gap, so the rest stay where your
 * thumb expects them. Every turn starts with all of them back.
 */
export function Hand({ hand }: { hand: readonly string[] }) {
  const used = usedSlots(hand, draft.value);
  return (
    <div class="hand-tiles" role="group" aria-label="Your tiles">
      {hand.map((letter, i) =>
        used[i] ? (
          <span key={i} class="hand-slot" aria-hidden="true" />
        ) : (
          <button
            key={i}
            type="button"
            class="hand-tile"
            disabled={busy.value}
            onClick={() => {
              addLetter(letter, i);
            }}
          >
            {upper(letter)}
          </button>
        ),
      )}
    </div>
  );
}
