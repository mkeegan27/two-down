import type { Turn } from '@two-down/game';
import { GiveUp } from '../components/GiveUp';
import { GameMenu } from '../components/GameMenu';
import { TopBar } from '../components/TopBar';
import { describeTurn } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { beginTurn, leaveGame, lastTurn, names, seat, view } from '../store';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

/**
 * Between turns. Shows only what both players may see: the move just made.
 * The next player taps in, so the last player's tiles and the word they were
 * cluing are never on screen while the phone changes hands.
 */
export function HandoffScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const v = view.value;
  if (!v) return null;
  const next = names.value[seat.value];
  const last = lastTurn.value;

  return (
    <main class="screen handoff">
      <TopBar turns={v.turns} onBack={leaveGame} menu={<GameMenu />} />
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
      {/* Nobody is stuck before the first move. */}
      {last && <GiveUp />}
    </main>
  );
}

/** The move just made, as tiles, with its sentence for screen readers. */
function LastMove({ turn }: { turn: Turn }) {
  const text = describeTurn(turn, names.value);
  return (
    <section class="handoff-last" aria-label="Last move">
      <span class={`seat-dot seat-dot--${turn.seat}`} aria-hidden="true" />
      {turn.kind === 'pass' ? (
        <span class="handoff-move" aria-hidden="true">
          Passed
        </span>
      ) : (
        <MoveTiles turn={turn} />
      )}
      {turn.kind === 'guess' && (
        <span class="muted" aria-hidden="true">
          {turn.correct ? 'Solved' : 'Not it'}
        </span>
      )}
      <p class="visually-hidden">{text}</p>
    </section>
  );
}

/**
 * The word just played: a hint in its colors, a solved word all in the right
 * spot, and a miss struck through as it is on the board. They're the tiles it
 * was typed in, carried over.
 */
function MoveTiles({ turn }: { turn: Exclude<Turn, { kind: 'pass' }> }) {
  const word = turn.kind === 'hint' ? turn.word : turn.guess;
  const miss = turn.kind === 'guess' && !turn.correct;
  return (
    <span
      class={`handoff-tiles${miss ? ' handoff-tiles--miss' : ''}`}
      aria-hidden="true"
      style={{ '--n': word.length }}
    >
      {Array.from(word, (letter, i) => {
        const shared = { letter, delay: `${200 + i * 60}ms`, 'data-arrives': `played-${i}` };
        if (miss) return <Tile key={i} {...shared} variant="empty" />;
        const state = turn.kind === 'hint' ? STATE_OF[turn.colors[i] ?? 'grey'] : 'right';
        return <Tile key={i} {...shared} state={state} />;
      })}
    </span>
  );
}
