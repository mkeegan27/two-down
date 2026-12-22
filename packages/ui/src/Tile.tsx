/** In the right spot, in the word somewhere else, or not in it at all. */
export type TileState = 'right' | 'present' | 'absent';

/**
 * A lettered tile. Hue is never the only signal: a right-spot tile is dark
 * with a white letter, an in-the-word tile light with a dark letter, and a
 * not-in-the-word tile fades.
 * The tile itself is decorative; whoever renders it supplies the text.
 *
 * A pending tile, still being spelled, sits slightly askew.
 */
export function Tile({
  letter,
  state,
  pending = false,
  small = false,
  variant,
  delay,
  ...data
}: {
  letter: string;
  state?: TileState | undefined;
  pending?: boolean;
  small?: boolean;
  /**
   * An unknown letter, a faint one, a slot to type into, or a plain block,
   * for a letter that says nothing about anyone's word.
   */
  variant?: 'plain' | 'empty' | 'ghost' | 'open' | 'input' | 'cursor' | undefined;
  /** Drops the tile onto its row after this long. */
  delay?: string | undefined;
  /** Marks a game's own animations find the tile by. */
  [mark: `data-${string}`]: string | number | undefined;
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
      {...data}
    >
      {letter.toUpperCase()}
    </span>
  );
}
