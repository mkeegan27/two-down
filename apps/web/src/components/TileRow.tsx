import type { TileColor } from '@two-down/game';
import { describeRow, upper } from '../lib/describe';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

/** A played word in tiles, centered: teal unless it has colors of its own. */
export function TileRow({
  word,
  colors,
  label,
  travels = 'played',
  first = 0,
  sends = false,
}: {
  word: string;
  colors?: readonly TileColor[];
  /** Said before the word, e.g. "Your hint". */
  label: string;
  /** Which tiles these are, on their way between screens (`lib/transition.ts`). */
  travels?: string;
  /** The number its first tile travels under, when two words travel together. */
  first?: number;
  /** Whether a copy of it goes off to a friend with an invite (`sendOff` in `lib/motion.ts`). */
  sends?: boolean;
}) {
  return (
    <p class="tile-row" data-sends={sends || undefined}>
      <span class="visually-hidden">
        {label}: {colors ? describeRow(word, colors) : `${upper(word)}.`}
      </span>
      {Array.from(word, (letter, i) => (
        <Tile
          key={i}
          letter={letter}
          state={STATE_OF[colors?.[i] ?? 'green']}
          data-leaves={`${travels}-${first + i}`}
          data-arrives={`${travels}-${first + i}`}
        />
      ))}
    </p>
  );
}
