import { partnerOf, type TeamInfo } from '@two-down/game';
import { useState } from 'preact/hooks';
import { useFocusOnMount } from '../lib/focus';
import {
  busy,
  goToStart,
  notice,
  playPractice,
  practice,
  savedTeam,
  startPracticeGame,
} from '../store';

/**
 * Practice games: extra games beyond the daily, on puzzles the daily never
 * uses, kept out of stats. An unlocked phone starts one and sends a link; the
 * partner just joins. Games already going are listed first.
 */
export function PracticeScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const saved = savedTeam.value;
  const games = practice.value?.games ?? [];
  const unlocked = practice.value?.unlocked ?? false;
  const [name, setName] = useState(
    saved?.names[saved.seat] ?? games[0]?.names[games[0].seat] ?? '',
  );

  return (
    <main class="screen setup">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Practice
      </h1>
      <p class="lede">
        Extra games beyond the daily puzzle. They don’t count toward your stats or streak.
      </p>

      {games.length > 0 && (
        <section aria-labelledby="practice-games" class="practice-games">
          <h2 id="practice-games" class="section-label">
            Your practice games
          </h2>
          <ul class="practice-list">
            {games.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  class="button button--wide"
                  onClick={() => {
                    playPractice(g.id);
                  }}
                >
                  {gameLabel(g)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {unlocked && (
        <form
          class="setup-form"
          aria-labelledby="practice-new"
          onSubmit={(event) => {
            event.preventDefault();
            void startPracticeGame(name);
          }}
        >
          <h2 id="practice-new" class="section-label">
            New practice game
          </h2>
          <div class="field">
            <label htmlFor="practice-name">Your name</label>
            <input
              id="practice-name"
              class="text-input"
              type="text"
              value={name}
              required
              maxLength={20}
              autoComplete="given-name"
              onInput={(e) => {
                setName(e.currentTarget.value);
              }}
            />
          </div>
          {notice.value && (
            <p class="status status--error" role="alert">
              {notice.value}
            </p>
          )}
          <button type="submit" class="button button--primary button--wide" disabled={busy.value}>
            {busy.value ? 'Starting…' : 'Start a practice game'}
          </button>
        </form>
      )}
    </main>
  );
}

function gameLabel(g: TeamInfo): string {
  const them = g.names[partnerOf(g.seat)];
  return them ? `With ${them}` : 'Waiting for a partner';
}
