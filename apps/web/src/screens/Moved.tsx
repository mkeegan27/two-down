import { useFocusOnMount } from '../lib/focus';
import { goToStart } from '../store';

/** This phone's seat was taken with a newer join link, so the server signed it out mid-game. */
export function MovedScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Your game moved to another phone
      </h1>
      <p class="lede">
        Someone used a new link to take your seat, so this phone is signed out. If that wasn’t you,
        ask your partner for a new link to take it back.
      </p>
      <button type="button" class="button button--primary button--wide" onClick={goToStart}>
        Go to 2 Down
      </button>
    </main>
  );
}
