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
  answer,
  title = 'Best hint',
  children,
}: {
  best: BestHint;
  whose: string;
  /** The word it was about, to show above it with their letters lined up. */
  answer?: string;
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
      <div class="best-hint-rows" aria-hidden="true">
        {answer && (
          <span class="best-hint-tiles">
            {Array.from(answer).map((letter, i) => (
              <Tile key={i} letter={letter} variant="plain" small />
            ))}
          </span>
        )}
        <span class="best-hint-tiles">
          {Array.from(hint.word).map((letter, i) => (
            <Tile key={i} letter={letter} state={STATE_OF[hint.colors[i] ?? 'grey']} small />
          ))}
        </span>
      </div>
      <p class={`seat-mark seat-mark--${hint.seat}`}>{describeBestHint(best, whose, answer)}</p>
      {children}
    </section>
  );
}
