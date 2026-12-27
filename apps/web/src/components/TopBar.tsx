import { countsAsTurn, MAX_TURNS, type Turn } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import type { ComponentChildren } from 'preact';
import { turnLabel } from '../lib/describe';

/**
 * The way back, the game's name or the screen's heading, and one dot per turn used, in the color of
 * who took it. The count beside them is the turn about to be played, or once solved, the turns taken.
 */
export function TopBar({
  turns,
  onBack,
  children,
  menu,
  tag,
  solved = false,
}: {
  turns: readonly Turn[];
  onBack: () => void;
  children?: ComponentChildren;
  /** A quiet word over the title, like "Practice". */
  tag?: string | undefined;
  /** A menu button at the far end, after the turn dots. */
  menu?: ComponentChildren;
  /** Both words are in, so there's no next turn. */
  solved?: boolean;
}) {
  const taken = turns.filter(countsAsTurn);
  const n = solved ? taken.length : taken.length + 1;
  const slots = Math.max(MAX_TURNS, taken.length);
  return (
    <div class="top-bar">
      <BackButton onClick={onBack} />
      {tag ? (
        <span class="top-bar-start">
          <span class="top-bar-tag">{tag}</span>
          {children ?? <span class="brand">2 Down</span>}
        </span>
      ) : (
        (children ?? <span class="brand">2 Down</span>)
      )}
      <span class="top-bar-end">
        <span class="turn-dots" role="img" aria-label={turnLabel(n, solved)}>
          <span class="turn-dots-row" aria-hidden="true">
            {/* In fives, so beside a long name they break into even rows. */}
            {Array.from({ length: Math.ceil(slots / 5) }, (_, row) => (
              <span key={row} class="turn-dots-five">
                {Array.from({ length: Math.min(5, slots - row * 5) }, (_, i) => {
                  const seat = taken[row * 5 + i]?.seat;
                  return <span key={i} class={seat ? `turn-dot turn-dot--${seat}` : 'turn-dot'} />;
                })}
              </span>
            ))}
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
