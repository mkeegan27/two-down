import { countsAsTurn, MAX_TURNS, type Turn } from '@two-down/game';
import type { ComponentChildren } from 'preact';
import { turnLabel } from '../lib/describe';

/** The game's name, or the screen's heading, and one dot per turn used, in the color of who took it. */
export function TopBar({
  turns,
  children,
  menu,
  tag,
}: {
  turns: readonly Turn[];
  children?: ComponentChildren;
  /** A quiet word over the title, like "Practice". */
  tag?: string | undefined;
  /** A menu button at the far end, after the turn dots. */
  menu?: ComponentChildren;
}) {
  const taken = turns.filter(countsAsTurn);
  const n = taken.length + 1;
  const slots = Math.max(MAX_TURNS, taken.length);
  return (
    <div class="top-bar">
      {tag ? (
        <span class="top-bar-start">
          <span class="top-bar-tag">{tag}</span>
          {children ?? <span class="brand">2 Down</span>}
        </span>
      ) : (
        (children ?? <span class="brand">2 Down</span>)
      )}
      <span class="top-bar-end">
        <span class="turn-dots" role="img" aria-label={turnLabel(n)}>
          <span class="turn-dots-row" aria-hidden="true">
            {Array.from({ length: slots }, (_, i) => {
              const seat = taken[i]?.seat;
              return <span key={i} class={seat ? `turn-dot turn-dot--${seat}` : 'turn-dot'} />;
            })}
          </span>
          <span aria-hidden="true">
            {n}/{MAX_TURNS}
          </span>
        </span>
        {menu}
      </span>
    </div>
  );
}
