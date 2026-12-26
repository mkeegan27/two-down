import { Tile } from '@two-down/ui';
import { HAND_SIZE } from '../lib/replay';

/**
 * A player's rack: their letters standing on a ledge. Seen from across the
 * table they're blank, and before anyone sits down there are only the spots.
 */
export function Rack({
  letters = '',
  empty = false,
  name,
  drop,
  out = [],
}: {
  /** What's on the tiles, on a rack you can see the front of. */
  letters?: string;
  empty?: boolean;
  /** Whose letters they are, on the front of the ledge. */
  name?: string;
  /** Sets the tiles down one by one, starting after this many ms. */
  drop?: number | undefined;
  /** The spots whose letters go to spell a hint. */
  out?: readonly number[] | undefined;
}) {
  return (
    <div class="rack" aria-hidden="true">
      <div class="rack-tiles">
        {Array.from({ length: HAND_SIZE }, (_, i) => (
          <Tile
            key={i}
            letter={letters[i] ?? ''}
            variant={empty ? 'empty' : 'plain'}
            delay={drop === undefined || empty ? undefined : `${drop + i * 45}ms`}
            data-slot={i}
            data-out={out.includes(i) ? '' : undefined}
          />
        ))}
      </div>
      {name && <p class="rack-name">{name}</p>}
    </div>
  );
}
