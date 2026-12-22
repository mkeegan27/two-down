import { partnerOf } from '@two-down/game';
import { InAppWarning } from '../components/InAppWarning';
import { useFocusOnMount } from '../lib/focus';
import { useNameField } from '../lib/name';
import { busy, createTeam, leaveTeamStart, notice, savedTeam } from '../store';

/**
 * Two phones, first time: your name, then a team and a link for your partner.
 * With a saved partner already, the same thing starts a second team, for
 * someone new, and the saved partner stays.
 */
export function TeamStartScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const saved = savedTeam.value;
  const savedName = saved ? saved.names[partnerOf(saved.seat)] : null;
  const [name, setName] = useNameField(saved?.names[saved.seat]);

  return (
    <main class="screen setup">
      <button type="button" class="button button--text back" onClick={leaveTeamStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {saved ? 'Play with someone new' : 'Start a game with a friend'}
      </h1>
      <p class="lede">
        {saved
          ? `Start a team with them, then send them a link. ${savedName ?? 'Your saved partner'} stays your partner too, with your own stats.`
          : 'You each play on your own phone. Say who’s asking, then send your friend a link.'}
      </p>
      <InAppWarning />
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
