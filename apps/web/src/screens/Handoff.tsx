import { turnNumber } from '@two-down/game';
import { useState } from 'preact/hooks';
import { TurnList } from '../components/TurnList';
import { turnLabel } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { beginTurn, game, giveUp, lastTurn, names, seat } from '../store';

/**
 * Between turns. Shows only what both players may see: the move just made.
 * The next player taps in, so the last player's tiles and the word they were
 * cluing are never on screen while the phone changes hands.
 */
export function HandoffScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const g = game.value;
  if (!g) return null;
  const next = names.value[seat.value];
  const last = lastTurn.value;

  return (
    <main class="screen handoff">
      {last ? (
        <section class="handoff-last" aria-label="Last move">
          <TurnList turns={[last]} names={names.value} />
        </section>
      ) : (
        <p class="handoff-first">
          {next} goes first today. Pass the phone back and forth, one move each.
        </p>
      )}

      <h1 ref={headingRef} tabIndex={-1} class={`handoff-title seat-mark seat-mark--${seat.value}`}>
        Pass the phone to {next}
      </h1>
      <p class="muted">
        {turnLabel(turnNumber(g))}. Only {next} should look past this screen.
      </p>

      <button type="button" class="button button--primary button--wide" onClick={beginTurn}>
        Start {next}’s turn
      </button>

      <GiveUp />
    </main>
  );
}

/** Ending early takes two taps, so a stray one can't throw the game away. */
function GiveUp() {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        class="button button--text"
        onClick={() => {
          setAsking(true);
        }}
      >
        Stuck? Reveal the words
      </button>
    );
  }
  return (
    <div class="confirm" role="group" aria-labelledby="give-up-question">
      <p id="give-up-question">Reveal both words and end today’s game?</p>
      <div class="actions">
        <button
          type="button"
          class="button button--quiet"
          onClick={() => {
            setAsking(false);
          }}
        >
          Keep playing
        </button>
        <button type="button" class="button button--primary" onClick={giveUp}>
          Reveal
        </button>
      </div>
    </div>
  );
}
