import type { TileColor } from '@two-down/game';
import { describeRow } from '../lib/describe';
import { STATE_OF, Tile } from '../Tile';

/**
 * A hint as a Wordle row: one tile per letter, colored against the word it
 * clues. The tiles are decorative; the sentence beside them is what's read.
 */
export function ClueRow({
  word,
  colors,
  pending = false,
}: {
  word: string;
  colors?: readonly TileColor[] | undefined;
  pending?: boolean;
}) {
  return (
    <div class="clue-row">
      <span class="clue-row-tiles" aria-hidden="true">
        {Array.from(word).map((letter, i) => {
          const color = colors?.[i];
          return (
            <Tile key={i} letter={letter} state={color && STATE_OF[color]} pending={pending} />
          );
        })}
      </span>
      {colors && <span class="visually-hidden">{describeRow(word, colors)}</span>}
    </div>
  );
}
