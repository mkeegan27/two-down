import type { BestHint } from '@two-down/game';
import { describeBestHint } from '../lib/describe';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

/** A nod to the hint that told the most: its tiles, whose it was, and what it did. */
export function BestHintNod({ best, whose }: { best: BestHint; whose: string }) {
  const { hint } = best;
  return (
    <section aria-labelledby="best-hint-title" class="best-hint">
      <h2 id="best-hint-title" class="section-label">
        Best hint
      </h2>
      <span class="best-hint-tiles" aria-hidden="true">
        {Array.from(hint.word).map((letter, i) => (
          <Tile key={i} letter={letter} state={STATE_OF[hint.colors[i] ?? 'grey']} small />
        ))}
      </span>
      <p class={`seat-mark seat-mark--${hint.seat}`}>{describeBestHint(best, whose)}</p>
    </section>
  );
}
