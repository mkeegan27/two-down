import type { TeamInfo } from '@two-down/game';
import { nextGame, partnerName, playLabel } from '../lib/next-game';
import { partnerJoined, playExtra, playTogether } from '../store';
import { GoButton } from './GoButton';

/** Opens the game a pair plays next, or starts them another. */
export function PlayButton({
  t,
  quiet = false,
}: {
  t: TeamInfo | null;
  /** Something else is the main thing to do, since it's the partner's move. */
  quiet?: boolean;
}) {
  const { n, view, again } = nextGame(t);
  return (
    <GoButton
      class={`button button--big ${quiet ? 'button--quiet-main' : 'button--primary'}`}
      doing={partnerJoined(t) ? 'Opening your game' : undefined}
      onClick={() =>
        void (again || (n !== null && partnerJoined(t)) ? playExtra(t?.id) : playTogether(t?.id))
      }
    >
      {again
        ? `Play again with ${(t && partnerName(t)) ?? 'them'}`
        : quiet
          ? 'See your game'
          : playLabel(t, view)}
    </GoButton>
  );
}
