import { useState } from 'preact/hooks';
import { InAppWarning } from '../components/InAppWarning';
import { BackButton } from '../components/BackButton';
import { CodeInput } from '../components/CodeInput';
import { useFocusOnMount } from '../lib/focus';
import { busy, enterShortCode, goToStart, notice } from '../store';

/** Joining side by side: type the four letters on your partner's screen. */
export function CodeScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [code, setCode] = useState('');

  return (
    <main class="screen setup">
      <BackButton onClick={goToStart} />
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
          <CodeInput
            id="short-code"
            value={code}
            onChange={setCode}
            describedBy={notice.value ? 'code-error' : undefined}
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
