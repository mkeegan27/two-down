import type { Seat, TileColor } from '@two-down/game';

export type TileState = 'right' | 'present' | 'absent';

export const STATE_OF: Record<TileColor, TileState> = {
  green: 'right',
  yellow: 'present',
  grey: 'absent',
};

/**
 * A lettered tile. Color is never the only signal: right-spot tiles carry a
 * filled dot and in-word tiles a hollow ring. The tile itself is decorative;
 * whoever renders it supplies the accessible text.
 *
 * `seat` marks who played it, with a solid or dashed underline in their color.
 * A pending tile is outlined until it's played.
 */
export function Tile({
  letter,
  state,
  seat,
  pending = false,
  small = false,
}: {
  letter: string;
  state?: TileState | undefined;
  seat?: Seat | undefined;
  pending?: boolean;
  small?: boolean;
}) {
  const classes = ['tile'];
  if (state) classes.push(`tile--${state}`);
  if (pending) classes.push('tile--pending');
  if (seat) classes.push(`tile--seat-${seat}`);
  if (small) classes.push('tile--small');
  return (
    <span class={classes.join(' ')} aria-hidden="true">
      {letter.toUpperCase()}
    </span>
  );
}
