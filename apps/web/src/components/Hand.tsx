import { usedSlots } from '../lib/compose';
import { upper } from '../lib/describe';
import { busy, draft, placeLetter } from '../store';

/**
 * The player's tiles, which work as their keyboard: tap one to put it on the
 * board at the cursor. A tile that's on the board leaves a gap, so the rest
 * stay where your thumb expects them.
 */
export function Hand({ hand, cluing }: { hand: readonly string[]; cluing: string }) {
  const used = usedSlots(hand, draft.value.pending);
  return (
    <section class="hand" aria-labelledby="hand-title">
      <div class="hand-heading">
        <h2 id="hand-title" class="section-label">
          Your tiles
        </h2>
        <p class="hand-cluing">{cluing}</p>
      </div>
      <div class="hand-tiles">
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
                placeLetter(letter, { say: 'where', slot: i });
              }}
            >
              {upper(letter)}
            </button>
          ),
        )}
      </div>
    </section>
  );
}
