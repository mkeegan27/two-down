import { useState } from 'preact/hooks';
import { InAppWarning } from '../components/InAppWarning';
import { BackButton } from '@two-down/ui';
import { CodeInput } from '../components/CodeInput';
import { GoButton } from '../components/GoButton';
import { useFocusOnMount } from '../lib/focus';
import { inHomeScreenApp } from '../lib/push';
import { enterShortCode, goToStart, notice } from '../store';

/**
 * Joining side by side: type the four letters on your partner's screen. In an
 * iPhone's Home Screen app, six letters from the browser bring its teams.
 */
export function CodeScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [code, setCode] = useState('');
  const inApp = inHomeScreenApp();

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
          <label htmlFor="short-code">
            The 4 letters on your partner’s phone{inApp && ', or 6 from your browser'}
          </label>
          <CodeInput
            id="short-code"
            value={code}
            onChange={setCode}
            describedBy={notice.value ? 'code-error' : undefined}
            forApp={inApp}
          />
        </div>
        {notice.value && (
          <p id="code-error" class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <GoButton type="submit" class="button button--primary button--wide" doing="Checking">
          Next
        </GoButton>
      </form>
      {inApp && (
        <p class="muted small">
          Missing a team? In your browser, open 2 Down, then <strong>Your team</strong> in the menu,
          and get a code for the app.
        </p>
      )}
    </main>
  );
}
