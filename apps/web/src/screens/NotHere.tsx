import { useFocusOnMount } from '../lib/focus';
import { goToStart } from '../store';

/**
 * A partner's link into a game, opened somewhere that isn't on the team: most often another browser
 * than the one they joined in. Only a link from Your team can bring their seat here.
 */
export function NotHereScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Your game isn’t saved here
      </h1>
      <p class="lede">
        Ask your partner for a new link. It’s under Your team, in the menu on their start screen.
      </p>
      <button type="button" class="button button--primary button--wide" onClick={goToStart}>
        Go to 2 Down
      </button>
    </main>
  );
}
