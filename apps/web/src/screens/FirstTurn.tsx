import { partnerOf } from '@two-down/game';
import { HintStep } from '../components/HintStep';
import { TileRow } from '../components/TileRow';
import { backToInvite, leaveGame, myTurn, names, playMode, view } from '../store';

/**
 * An invited friend's first turn, with one thing to do, like the solo round:
 * give their partner a hint. The hint they were given stays on top, but there's
 * no guessing yet, since one hint is rarely enough. With an invite, they play it
 * before joining, and give their name when they send it. Once it's played, the
 * turn screen takes over with both words, and their next turn is guided too
 * (`SecondTurn`).
 */
export function FirstTurn() {
  const v = view.value;
  if (!v) return null;
  const them = partnerOf(v.seat);
  const partner = names.value[them];
  const waiting = !myTurn.value;
  const given = v.turns.findLast((t) => t.kind === 'hint');

  return (
    <HintStep
      title={
        given
          ? `Now give ${partner} a hint`
          : waiting
            ? `${partner} goes first`
            : `You go first. Give ${partner} a hint`
      }
      line={`You can see ${partner}’s word, and ${partner} can’t. ${
        waiting ? 'Spell a hint while you wait.' : 'Spell something that helps.'
      }`}
      onBack={playMode.value === 'opening' ? backToInvite : leaveGame}
    >
      {given && (
        <div class="given-hint">
          <p class={`word-panel-title seat-mark seat-mark--${them}`} aria-hidden="true">
            {partner}’s hint for you
          </p>
          <TileRow
            word={given.word}
            colors={given.colors}
            label={`${partner}’s hint for you`}
            travels="given"
          />
        </div>
      )}
    </HintStep>
  );
}
