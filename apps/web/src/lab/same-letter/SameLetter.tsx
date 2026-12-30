import type { SameLetterView } from '@two-down/lab';
import { Tile } from '@two-down/ui';
import { upper } from '../../lib/describe';
import type { ScreenProps } from '../slot/game';

/** Five letters to pick from, and what you each picked in the rounds before. */
export function SameLetter({
  view,
  partner,
  next,
  canMove,
  play,
}: ScreenProps<SameLetterView, { pick: string }>) {
  const { letters, rounds, pick, partnerPicked } = view;
  return (
    <>
      <p role="status">
        {next === 'over'
          ? `You both picked ${upper(rounds.at(-1)?.yours ?? '')}!`
          : pick !== null
            ? `You picked ${upper(pick)}. Waiting for ${partner}.`
            : partnerPicked
              ? `${partner} has picked. Your turn.`
              : `Pick the letter you think ${partner} will pick.`}
      </p>
      <div class="same-letters" role="group" aria-label="Letters">
        {letters.map((letter) => (
          <button
            key={letter}
            type="button"
            class={
              letter === pick
                ? 'button button--primary button--going same-letter'
                : 'button same-letter'
            }
            aria-pressed={letter === pick}
            aria-disabled={!canMove}
            onClick={() => {
              if (canMove) play({ pick: letter });
            }}
          >
            {upper(letter)}
          </button>
        ))}
      </div>
      {rounds.length > 0 && (
        <ul class="same-rounds" aria-label="Rounds so far">
          {rounds.map(({ yours, theirs }, i) => (
            <li key={i} class="same-round">
              <span class="visually-hidden">
                You picked {upper(yours)}, and {partner} picked {upper(theirs)}.
              </span>
              <Tile letter={yours} state={yours === theirs ? 'right' : 'absent'} />
              <Tile letter={theirs} state={yours === theirs ? 'right' : 'absent'} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
