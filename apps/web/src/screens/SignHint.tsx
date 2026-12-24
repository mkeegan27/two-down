import { BackButton } from '@two-down/ui';
import { TileRow } from '../components/TileRow';
import { useFocusOnMount } from '../lib/focus';
import { useNameField } from '../lib/name';
import { backToHint, busy, names, notice, openingHint, partner, sendAnswer, slow } from '../store';

/** An invited friend has spelled their first hint: it joins them to the team, so now they sign it. */
export function SignHintScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [name, setName] = useNameField(null);
  const hint = openingHint.value;
  if (!hint) return null;
  const them = names.value[partner.value];

  return (
    <main class="screen setup">
      <BackButton onClick={backToHint} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Send it to {them}
      </h1>
      <div class="signed-hint">
        <TileRow word={hint.word} colors={hint.colors} label="Your hint" />
      </div>
      <form
        class="setup-form send-form"
        onSubmit={(event) => {
          event.preventDefault();
          void sendAnswer(name);
        }}
      >
        <div class="field">
          <label htmlFor="sign-name">Your name</label>
          <input
            id="sign-name"
            class="text-input"
            type="text"
            value={name}
            required
            maxLength={20}
            autoComplete="given-name"
            aria-describedby="sign-why"
            onInput={(e) => {
              setName(e.currentTarget.value);
            }}
          />
          <p id="sign-why" class="muted small">
            So {them} knows who’s playing.
          </p>
        </div>
        <div class="send-actions">
          {notice.value && (
            <p class="status status--error" role="alert">
              {notice.value}
            </p>
          )}
          <button type="submit" class="button button--primary button--big" disabled={busy.value}>
            {slow.value ? 'Sending…' : `Send to ${them}`}
          </button>
        </div>
      </form>
    </main>
  );
}
