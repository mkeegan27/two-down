import type { TileColor } from '@two-down/game';
import { describeRow, upper } from '../lib/describe';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

/** A played word in tiles, centered: teal unless it has colors of its own. */
export function TileRow({
  word,
  colors,
  label,
}: {
  word: string;
  colors?: readonly TileColor[];
  /** Said before the word, e.g. "Your hint". */
  label: string;
}) {
  return (
    <p class="tile-row">
      <span class="visually-hidden">
        {label}: {colors ? describeRow(word, colors) : `${upper(word)}.`}
      </span>
      {Array.from(word, (letter, i) => (
        <Tile key={i} letter={letter} state={STATE_OF[colors?.[i] ?? 'green']} />
      ))}
    </p>
  );
}
