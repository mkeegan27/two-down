import { useEffect, useState } from 'preact/hooks';
import { useFocusOnMount } from '../lib/focus';
import { goToStart, openPractice, unlockPractice } from '../store';

/** Opened from a practice link: unlocks practice games on this phone, or says the link is spent. */
export function PracticeUnlockScreen() {
  const [result, setResult] = useState<boolean | 'offline' | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setResult(undefined);
    void unlockPractice().then(setResult);
  }, [attempt]);

  if (result === undefined) {
    return (
      <main class="screen setup" aria-busy="true">
        <p class="muted" role="status">
          Opening your link…
        </p>
      </main>
    );
  }
  if (result === 'offline') {
    return (
      <Message title="Couldn’t open your link" lede="Check your connection, then try again.">
        <button
          type="button"
          class="button button--primary button--wide"
          onClick={() => {
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </button>
      </Message>
    );
  }
  if (!result) {
    return (
      <Message title="This link doesn’t work" lede="It may have expired.">
        <button type="button" class="button button--primary button--wide" onClick={goToStart}>
          Go to 2 Down
        </button>
      </Message>
    );
  }
  return (
    <Message
      title="Practice games are on"
      lede="Play extra games with anyone, beyond the daily puzzle. They don’t count toward your stats or streak. Find them any time in the ⋯ menu."
    >
      <div class="actions">
        <button type="button" class="button button--quiet" onClick={goToStart}>
          Not now
        </button>
        <button type="button" class="button button--primary" onClick={openPractice}>
          Start a practice game
        </button>
      </div>
    </Message>
  );
}

function Message({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: preact.ComponentChildren;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {title}
      </h1>
      <p class="lede">{lede}</p>
      {children}
    </main>
  );
}
