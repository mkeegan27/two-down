import { useState } from 'preact/hooks';
import { newAppCode, type ShortCode } from '../lib/api';
import { inAppleBrowser, inHomeScreenApp } from '../lib/push';
import { whatNext } from '../lib/describe';
import { announce, notice, screen } from '../store';
import { CodeTiles, useLiveCode } from './CodeTiles';

/**
 * Keeping an iPhone's browser and its Home Screen app on the same teams. The
 * app gets a copy of the browser's teams when it's added, and nothing after
 * that. So the browser shows a code here, and the app has a way to type it.
 * Everywhere else the two share their teams, and this shows nothing.
 */
export function AppCode() {
  if (inHomeScreenApp()) return <TypeCode />;
  return inAppleBrowser() ? <ShowCode /> : null;
}

function ShowCode() {
  const [code, setCode] = useState<ShortCode | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useLiveCode(code);

  async function show() {
    setBusy(true);
    notice.value = null;
    try {
      const made = await newAppCode();
      setCode(made);
      announce(`Your code is ${Array.from(made.code).join(' ')}.`);
    } catch (error) {
      notice.value = `Couldn’t make a code. ${whatNext(error)}`;
    }
    setBusy(false);
  }

  return (
    <section class="app-code" aria-labelledby="app-code-title">
      <h2 id="app-code-title" class="section-title">
        2 Down on your Home Screen
      </h2>
      {live ? (
        <div class="short-code">
          <p class="muted small">In the app, tap Join with a code and type</p>
          <CodeTiles code={live.code} />
          <p class="muted small">Works once, for 10 minutes. Keep it to yourself.</p>
        </div>
      ) : (
        <>
          <p class="muted small">
            Missing a team in the app? A code adds the teams you have here. You can play in both.
          </p>
          <button
            type="button"
            class="button button--wide"
            disabled={busy}
            onClick={() => void show()}
          >
            Get a code for the app
          </button>
        </>
      )}
    </section>
  );
}

function TypeCode() {
  return (
    <section class="app-code" aria-labelledby="app-code-title">
      <h2 id="app-code-title" class="section-title">
        Missing a team?
      </h2>
      <p class="muted small">A code from your browser adds the teams you have there.</p>
      <button
        type="button"
        class="button button--wide"
        onClick={() => {
          notice.value = null;
          screen.value = 'code';
        }}
      >
        Type a code
      </button>
    </section>
  );
}
