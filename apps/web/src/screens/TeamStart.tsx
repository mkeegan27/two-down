import { useState } from 'preact/hooks';
import { useFocusOnMount } from '../lib/focus';
import { busy, createTeam, goToStart, notice } from '../store';

/** Two phones, first time: your name, then a team and a link for your partner. */
export function TeamStartScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [name, setName] = useState('');

  return (
    <main class="screen setup">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Play on two phones
      </h1>
      <p class="lede">
        You each play on your own phone. Start a team, then send your partner a link.
      </p>
      <form
        class="setup-form"
        onSubmit={(event) => {
          event.preventDefault();
          void createTeam(name);
        }}
      >
        <div class="field">
          <label htmlFor="team-name">Your name</label>
          <input
            id="team-name"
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
          {busy.value ? 'Starting…' : 'Start a team'}
        </button>
      </form>
    </main>
  );
}
