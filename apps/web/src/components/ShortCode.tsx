import { CodeTiles, useLiveCode } from './CodeTiles';
import { GoButton } from './GoButton';
import { makeShortCode, team } from '../store';

/**
 * The open link's four-letter code, as tiles, for a partner sitting next to
 * you. It works for 10 minutes; after that, one tap makes a new one.
 */
export function ShortCode() {
  const live = useLiveCode(team.value?.shortCode ?? null);
  return (
    <section class="short-code" aria-labelledby="short-code-title">
      <h2 id="short-code-title" class="section-label">
        Or, side by side
      </h2>
      {live ? (
        <>
          <p class="muted small">On their phone, tap Join with a code and type</p>
          <CodeTiles code={live.code} />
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
