import { useEffect, useState } from 'preact/hooks';
import { GoButton } from './GoButton';
import { makeShortCode, team } from '../store';
import { Tile } from '@two-down/ui';

/**
 * The open link's four-letter code, as tiles, for a partner sitting next to
 * you. It works for 10 minutes; after that, one tap makes a new one.
 */
export function ShortCode() {
  const code = team.value?.shortCode ?? null;
  const [now, setNow] = useState(() => Date.now());

  // Redraw when the code runs out, so a dead code is never on screen.
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, code.expiresAt - Date.now()) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [code]);

  const live = code && code.expiresAt > now;
  return (
    <section class="short-code" aria-labelledby="short-code-title">
      <h2 id="short-code-title" class="section-label">
        Or, side by side
      </h2>
      {live ? (
        <>
          <p class="muted small">On their phone, tap Join with a code and type</p>
          <p class="short-code-tiles">
            <span class="visually-hidden">{Array.from(code.code).join(' ')}</span>
            {Array.from(code.code).map((letter, i) => (
              <Tile key={i} letter={letter} variant="plain" />
            ))}
          </p>
          <p class="muted small">Works for 10 minutes.</p>
        </>
      ) : (
        <GoButton
          class="button button--wide"
          doing="Making a code"
          onClick={() => void makeShortCode()}
        >
          Show a code to type instead
        </GoButton>
      )}
    </section>
  );
}
