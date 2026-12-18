import type { Turn } from '@two-down/game';
import { useState } from 'preact/hooks';
import { TopBar } from '../components/TopBar';
import { describeTurn, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { beginTurn, game, giveUp, lastTurn, names, seat } from '../store';
import { STATE_OF, Tile } from '../Tile';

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
      <TopBar game={g} />
      <div class="handoff-body">
        {last && <LastMove turn={last} />}
        <h1
          ref={headingRef}
          tabIndex={-1}
          class={`handoff-title seat-mark seat-mark--${seat.value}`}
        >
          <span class="visually-hidden">Pass the phone to </span>
          {next}
        </h1>
        {!last && <p class="muted">goes first</p>}
        <button type="button" class="button button--primary button--wide" onClick={beginTurn}>
          I’m {next}
        </button>
      </div>
      <GiveUp />
    </main>
  );
}

/** The move just made, as tiles, with its sentence for screen readers. */
function LastMove({ turn }: { turn: Turn }) {
  const text = describeTurn(turn, names.value);
  return (
    <section class="handoff-last" aria-label="Last move">
      <span class={`seat-dot seat-dot--${turn.seat}`} aria-hidden="true" />
      {turn.kind === 'hint' ? (
        <span class="handoff-tiles" aria-hidden="true" style={{ '--n': turn.word.length }}>
          {Array.from(turn.word).map((letter, i) => (
            <Tile key={i} letter={letter} state={STATE_OF[turn.colors[i] ?? 'grey']} />
          ))}
        </span>
      ) : (
        <span class="handoff-move" aria-hidden="true">
          {turn.kind === 'guess' ? `${upper(turn.guess)} ${turn.correct ? '✓' : '✗'}` : 'Passed'}
        </span>
      )}
      <p class="visually-hidden">{text}</p>
    </section>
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
