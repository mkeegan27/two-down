import type { TileColor } from '@two-down/game';

export type TileState = 'right' | 'present' | 'absent';

export const STATE_OF: Record<TileColor, TileState> = {
  green: 'right',
  yellow: 'present',
  grey: 'absent',
};

/**
 * A lettered tile. Hue is never the only signal: a right-spot tile is dark
 * with a white letter, an in-the-word tile light with a dark letter, and a
 * not-in-the-word tile fades.
 * The tile itself is decorative; whoever renders it supplies the text.
 *
 * A pending tile, still being spelled, has a dashed inner outline.
 */
export function Tile({
  letter,
  state,
  pending = false,
  small = false,
  variant,
  delay,
  from,
  col,
}: {
  letter: string;
  state?: TileState | undefined;
  pending?: boolean;
  small?: boolean;
  /**
   * An unknown letter, a faint one only the hinter sees, a slot to type into,
   * or a plain block, for a letter that says nothing about anyone's word.
   */
  variant?: 'plain' | 'empty' | 'ghost' | 'open' | 'input' | 'cursor' | undefined;
  /** A new hint's tile, set down on the row after this long. */
  delay?: string | undefined;
  /** A letter just pinned: the hint row (by index) it lifts out of. */
  from?: number | undefined;
  /** Which tile of that row, when it isn't the one in this tile's own column. */
  col?: number | undefined;
}) {
  const classes = ['tile'];
  if (state) classes.push(`tile--${state}`);
  if (pending) classes.push('tile--pending');
  if (small) classes.push('tile--small');
  if (variant) classes.push(`tile--${variant}`);
  if (delay) classes.push('tile--drop');
  return (
    <span
      class={classes.join(' ')}
      aria-hidden="true"
      style={delay ? { '--delay': delay } : undefined}
      data-from={from}
      data-col={col}
    >
      {letter.toUpperCase()}
    </span>
  );
}
