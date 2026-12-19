import { partnerOf, puzzleLabel, wordLengthOn, type TeamInfo } from '@two-down/game';
import { GameMenu } from '../components/GameMenu';
import { longDate } from '../lib/daily';
import { useFocusOnMount } from '../lib/focus';
import {
  busy,
  game,
  localOver,
  notice,
  openStats,
  partnerJoined,
  play,
  playTogether,
  playWithSomeoneNew,
  savedTeam,
  screen,
  teams,
  today,
} from '../store';
import { Tile, type TileState } from '../Tile';

const LEGEND: { state: TileState; letter: string; label: string }[] = [
  { state: 'right', letter: 'S', label: 'Right spot' },
  { state: 'present', letter: 'T', label: 'In the word' },
  { state: 'absent', letter: 'O', label: 'Not in the word' },
];

export function StartScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const todayIso = today.value;
  const label = puzzleLabel(todayIso);
  // Your saved partner gets the big button; anyone else you play with, a row below.
  const t = savedTeam.value;
  const others = teams.value?.slice(1) ?? [];
  const together = t ? playLabel(t, 'Invite your partner') : 'Play on two phones';
  const onePhone = !game.value
    ? 'Play on one phone'
    : localOver.value
      ? 'See the one-phone game'
      : 'Continue on one phone';

  return (
    <main class="splash">
      <div class="splash-menu">
        <GameMenu nudge={t} />
      </div>
      <Mark />
      <h1 ref={headingRef} tabIndex={-1} class="splash-title">
        2 Down
      </h1>
      <p class="splash-lede">
        A daily word puzzle for two. Each of you holds the letters to your partner’s word.
      </p>
      <p class="splash-meta">
        {longDate(todayIso)}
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
            onClick={() => void playTogether(t?.id)}
          >
            {busy.value ? 'Opening today’s game…' : together}
          </button>
          {others.map((o) => (
            <button
              key={o.id}
              type="button"
              class="button button--quiet button--wide"
              disabled={busy.value}
              onClick={() => void playTogether(o.id)}
            >
              {playLabel(o, 'Invite your new partner')}
            </button>
          ))}
          <button type="button" class="button button--quiet button--wide" onClick={play}>
            {onePhone}
          </button>
          {notice.value && (
            <p class="status status--error" role="alert">
              {notice.value}
            </p>
          )}
          <div class="splash-links">
            {t && (
              <button type="button" class="button button--text" onClick={playWithSomeoneNew}>
                Play with someone new
              </button>
            )}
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
          </div>
          {t && (
            <div class="splash-links">
              {partnerJoined(t) && (
                <button
                  type="button"
                  class="button button--text"
                  onClick={() => {
                    openStats(t.id);
                  }}
                >
                  Stats
                </button>
              )}
              <button
                type="button"
                class="button button--text"
                onClick={() => {
                  notice.value = null;
                  screen.value = 'team-settings';
                }}
              >
                {others.length > 0 ? 'Your teams' : 'Your team'}
              </button>
            </div>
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

/** "Play with Sam", or `waiting` while nobody has taken the link yet. */
function playLabel(t: TeamInfo, waiting: string): string {
  const name = t.names[partnerOf(t.seat)];
  return partnerJoined(t) && name ? `Play with ${name}` : waiting;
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
