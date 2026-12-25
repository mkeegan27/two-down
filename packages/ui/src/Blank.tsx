import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/**
 * Covers something that's still loading with a blank block, at the size it
 * will be. Blocks lie askew and lift one at a time, in `order`. Once it's
 * here, the block turns straight and pops off to show it underneath. If it was
 * never waited for, there's no block.
 */
export function Blank({
  waiting,
  order = 0,
  covered,
  children,
}: {
  waiting: boolean;
  /** Its place in line, for lifting and popping off in turn. */
  order?: number;
  /** It turns up where something was being waited for, so it pops off a block too. */
  covered?: boolean;
  children: ComponentChildren;
}) {
  const cover = useCover(waiting, covered);
  return (
    <span class={cover ? `blank blank--${cover}` : 'blank'} style={{ '--order': order }}>
      <span class="blank-under">{children}</span>
    </span>
  );
}

/** Whether a blank block is `on` something, on its way `off` it, or was never there. */
export function useCover(waiting: boolean, already = false): 'on' | 'off' | null {
  const [covered, setCovered] = useState(waiting || already);
  if (waiting && !covered) setCovered(true);
  if (waiting) return 'on';
  return covered ? 'off' : null;
}
