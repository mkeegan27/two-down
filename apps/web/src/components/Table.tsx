import type { Seat } from '@two-down/game';
import type { ComponentChildren } from 'preact';
import { Rack } from './Rack';

/**
 * The pages around the game are the table it's played on: your partner's side
 * across the top, yours at the bottom, and what's going on in between. These
 * go in a `main` with the class `table`.
 */

type RackLook = 'full' | 'empty' | 'none';

/** The other side of the table: who's there, and their rack from behind. */
export function FarSide({ name, seat, rack }: { name?: string; seat: Seat; rack: RackLook }) {
  return (
    <div class="table-far">
      {name && (
        <p class={`table-name seat-mark seat-mark--${seat}`} aria-hidden="true">
          {name}
        </p>
      )}
      <PageRack look={rack} />
    </div>
  );
}

/** Your side: your rack, under your name or whatever stands in for it. */
export function NearSide({
  seat,
  rack,
  children,
}: {
  seat: Seat;
  rack: RackLook;
  children?: ComponentChildren;
}) {
  return (
    <div class="table-near">
      {children ?? (
        <p class={`table-name seat-mark seat-mark--${seat}`} aria-hidden="true">
          You
        </p>
      )}
      <PageRack look={rack} />
    </div>
  );
}

function PageRack({ look }: { look: RackLook }) {
  return look === 'none' ? (
    <div class="rack" aria-hidden="true">
      <div class="rack-tiles" />
    </div>
  ) : (
    <Rack empty={look === 'empty'} drop={200} />
  );
}
