import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../../lib/focus';
import { go } from '../path';

/** An address that isn't a puzzle. `again` is where to play instead. */
export function BadLink({ again }: { again: string }) {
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
      <p class="muted">Part of it may be missing. Ask for it again, or play one of your own.</p>
      <button
        type="button"
        class="button button--primary button--wide"
        onClick={() => {
          go(again);
        }}
      >
        Play
      </button>
    </main>
  );
}
