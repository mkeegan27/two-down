import type { TileColor } from '@two-down/game';

export type TileState = 'right' | 'present' | 'absent';

export const STATE_OF: Record<TileColor, TileState> = {
  green: 'right',
  yellow: 'present',
  grey: 'absent',
};

/**
 * A lettered tile. Color is never the only signal: a right-spot tile is
 * filled, an in-the-word tile is ringed, and a not-in-the-word tile fades.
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
  motion,
  delay,
}: {
  letter: string;
  state?: TileState | undefined;
  pending?: boolean;
  small?: boolean;
  /** An unknown letter, a faint one only the hinter sees, or a slot to type into. */
  variant?: 'empty' | 'ghost' | 'open' | 'input' | 'cursor' | undefined;
  /** News on arrival: a hint tile flips to show its color; a pinned letter rises in. */
  motion?: 'flip' | 'rise' | undefined;
  delay?: string | undefined;
}) {
  const classes = ['tile'];
  if (state) classes.push(`tile--${state}`);
  if (pending) classes.push('tile--pending');
  if (small) classes.push('tile--small');
  if (variant) classes.push(`tile--${variant}`);
  if (motion) classes.push(`tile--${motion}`);
  return (
    <span
      class={classes.join(' ')}
      aria-hidden="true"
      style={delay ? { '--delay': delay } : undefined}
    >
      {letter.toUpperCase()}
    </span>
  );
}
