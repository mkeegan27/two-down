import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../../lib/focus';
import { go, path } from '../path';
import { GuessHint } from './GuessHint';
import { PlayHole } from './PlayHole';
import { readAddress } from './rules';

/**
 * Hint golf's pages: /lab/golf/3 is a word to find a hint for, and
 * /lab/golf/3/hold is that hint, sent to a friend to guess the word from.
 */
export function Golf() {
  const asked = readAddress(path.value);
  if (!asked) return <BadLink />;
  const { hole, hint } = asked;
  // Keyed by address, so each one starts fresh.
  return hint ? (
    <GuessHint key={path.value} hole={hole} hint={hint} />
  ) : (
    <PlayHole key={path.value} hole={hole} />
  );
}

function BadLink() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        This link doesn’t work
      </h1>
      <p class="muted">Part of it may be missing. Ask for it again, or play a word of your own.</p>
      <button
        type="button"
        class="button button--primary button--wide"
        onClick={() => {
          go('/lab/golf');
        }}
      >
        Play hint golf
      </button>
    </main>
  );
}
