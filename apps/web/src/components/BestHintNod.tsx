import type { BestHint } from '@two-down/game';
import type { ComponentChildren } from 'preact';
import { describeBestHint } from '../lib/describe';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

/**
 * A nod to the hint that told the most, in one game or ever: its tiles, whose
 * it was, and what it did.
 */
export function BestHintNod({
  best,
  whose,
  title = 'Best hint',
  children,
}: {
  best: BestHint;
  whose: string;
  title?: string;
  /** Anything to add below, such as the day it was given. */
  children?: ComponentChildren;
}) {
  const { hint } = best;
  return (
    <section aria-labelledby="best-hint-title" class="best-hint">
      <h2 id="best-hint-title" class="section-label">
        {title}
      </h2>
      <span class="best-hint-tiles" aria-hidden="true">
        {Array.from(hint.word).map((letter, i) => (
          <Tile key={i} letter={letter} state={STATE_OF[hint.colors[i] ?? 'grey']} small />
        ))}
      </span>
      <p class={`seat-mark seat-mark--${hint.seat}`}>{describeBestHint(best, whose)}</p>
      {children}
    </section>
  );
}
