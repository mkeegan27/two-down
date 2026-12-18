import { localToday, partnerOf, puzzleLabel, wordLengthOn } from '@two-down/game';
import { useFocusOnMount } from '../lib/focus';
import {
  busy,
  game,
  localOver,
  notice,
  partnerJoined,
  play,
  playTogether,
  screen,
  team,
} from '../store';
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
  const t = team.value;
  const partnerName = t ? t.names[partnerOf(t.seat)] : null;
  const together = !t
    ? 'Play on two phones'
    : partnerJoined(t) && partnerName
      ? `Play with ${partnerName}`
      : 'Invite your partner';
  const onePhone = !game.value
    ? 'Play on one phone'
    : localOver.value
      ? 'See the one-phone game'
      : 'Continue on one phone';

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
        <div class="splash-actions">
          <button
            type="button"
            class="button button--primary button--wide"
            disabled={busy.value}
            onClick={() => void playTogether()}
          >
            {busy.value ? 'Opening today’s game…' : together}
          </button>
          <button type="button" class="button button--quiet button--wide" onClick={play}>
            {onePhone}
          </button>
          {notice.value && (
            <p class="status status--error" role="alert">
              {notice.value}
            </p>
          )}
          {t === null && (
            <button
              type="button"
              class="button button--text"
              onClick={() => {
                notice.value = null;
                screen.value = 'code';
              }}
            >
              Join with a code
            </button>
          )}
          {t && (
            <button
              type="button"
              class="button button--text"
              onClick={() => {
                notice.value = null;
                screen.value = 'team-settings';
              }}
            >
              Your team
            </button>
          )}
        </div>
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
