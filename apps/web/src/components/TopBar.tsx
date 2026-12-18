import { MAX_TURNS, turnNumber, type GameState } from '@two-down/game';
import type { ComponentChildren } from 'preact';
import { turnLabel } from '../lib/describe';

/** The game's name, or the screen's heading, and one dot per turn in the color of who took it. */
export function TopBar({ game, children }: { game: GameState; children?: ComponentChildren }) {
  const n = turnNumber(game);
  const slots = Math.max(MAX_TURNS, game.turns.length);
  return (
    <div class="top-bar">
      {children ?? <span class="brand">2 Down</span>}
      <span class="turn-dots" role="img" aria-label={turnLabel(n)}>
        <span class="turn-dots-row" aria-hidden="true">
          {Array.from({ length: slots }, (_, i) => {
            const seat = game.turns[i]?.seat;
            return <span key={i} class={seat ? `turn-dot turn-dot--${seat}` : 'turn-dot'} />;
          })}
        </span>
        <span aria-hidden="true">
          {n}/{MAX_TURNS}
        </span>
      </span>
    </div>
  );
}
