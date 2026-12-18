export type TileState = 'right' | 'present' | 'absent';

/**
 * A lettered tile. Color is never the only signal: right-spot tiles carry a
 * filled dot and in-word tiles a hollow ring. The tile itself is decorative
 * here; whoever renders it supplies the accessible text next to it.
 */
export function Tile({ letter, state }: { letter: string; state: TileState }) {
  return (
    <span class={`tile tile--${state}`} aria-hidden="true">
      {letter}
    </span>
  );
}
