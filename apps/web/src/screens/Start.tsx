import { localToday, puzzleLabel, wordLengthOn } from '@two-down/game';
import { useFocusOnMount } from '../lib/focus';
import { game, over, play } from '../store';
import { Tile, type TileState } from '../Tile';

const LEGEND: { state: TileState; letter: string; label: string }[] = [
  { state: 'right', letter: 'S', label: 'Right spot' },
  { state: 'present', letter: 'T', label: 'In the word' },
  { state: 'absent', letter: 'O', label: 'Not in the word' },
];

const now = new Date();
const today = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}).format(now);
const todayIso = localToday(now);
const label = puzzleLabel(todayIso);

export function StartScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const action = !game.value ? 'Play' : over.value ? 'See today’s game' : 'Continue';
  return (
    <main class="splash">
      <Mark />
      <h1 ref={headingRef} tabIndex={-1} class="splash-title">
        2 Down
      </h1>
      <p class="splash-lede">
        A daily word puzzle for two. Each of you holds the letters to your partner’s word.
      </p>
      <p class="splash-meta">
        {today}
        <br />
        {label
          ? `${label} · ${wordLengthOn(todayIso)} letters`
          : 'The first puzzle isn’t ready yet.'}
      </p>

      {label && (
        <button
          type="button"
          class="button button--primary button--wide splash-play"
          onClick={play}
        >
          {action}
        </button>
      )}

      <section class="legend" aria-labelledby="legend-title">
        <h2 id="legend-title" class="legend-title">
          How tiles read
        </h2>
        <ul class="legend-list">
          {LEGEND.map(({ state, letter, label }) => (
            <li key={state} class="legend-item">
              <Tile letter={letter} state={state} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

/** The word DOWN entered down a crossword column, numbered 2. Decorative: the h1 names the game. */
function Mark() {
  return (
    <div class="mark" aria-hidden="true">
      {['D', 'O', 'W', 'N'].map((letter, i) => (
        <span key={letter} class="mark-square">
          {i === 0 && <span class="mark-number">2</span>}
          {letter}
        </span>
      ))}
    </div>
  );
}
