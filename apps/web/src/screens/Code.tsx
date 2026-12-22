import { useState } from 'preact/hooks';
import { InAppWarning } from '../components/InAppWarning';
import { useFocusOnMount } from '../lib/focus';
import { busy, enterShortCode, goToStart, notice } from '../store';

/** Joining side by side: type the four letters on your partner's screen. */
export function CodeScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [code, setCode] = useState('');

  return (
    <main class="screen setup">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Join with a code
      </h1>
      <InAppWarning />
      <form
        class="setup-form"
        onSubmit={(event) => {
          event.preventDefault();
          void enterShortCode(code);
        }}
      >
        <div class="field">
          <label htmlFor="short-code">The 4 letters on your partner’s phone</label>
          <input
            id="short-code"
            class="text-input code-input"
            type="text"
            value={code}
            required
            minLength={4}
            maxLength={4}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellcheck={false}
            aria-describedby={notice.value ? 'code-error' : undefined}
            onInput={(e) => {
              setCode(e.currentTarget.value.toUpperCase());
            }}
          />
        </div>
        {notice.value && (
          <p id="code-error" class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <button type="submit" class="button button--primary button--wide" disabled={busy.value}>
          {busy.value ? 'Checking…' : 'Next'}
        </button>
      </form>
    </main>
  );
}
