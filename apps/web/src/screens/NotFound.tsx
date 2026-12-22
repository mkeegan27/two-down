import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { goToStart } from '../store';

/** An address that isn't a page here. The server sends it with a real 404. */
export function NotFoundScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen handoff">
      <div class="handoff-body">
        <span class="handoff-tiles" aria-hidden="true" style={{ '--n': 3 }}>
          <Tile letter="4" state={STATE_OF.green} />
          <Tile letter="0" state={STATE_OF.grey} />
          <Tile letter="4" state={STATE_OF.yellow} />
        </span>
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          Page not found
        </h1>
        <p class="lede">There’s nothing at this address, but today’s puzzle is waiting.</p>
        <button type="button" class="button button--primary button--wide" onClick={goToStart}>
          Go to 2 Down
        </button>
      </div>
    </main>
  );
}
