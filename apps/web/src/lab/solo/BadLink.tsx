import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../../lib/focus';
import { go } from '../path';

/** An address that isn't a puzzle. `again` is where to play instead. */
export function BadLink({ again }: { again: string }) {
  return (
    <Stopped
      title="This link doesn’t work"
      why="Part of it may be missing. Ask for it again, or play one of your own."
      action="Play"
      onAction={() => {
        go(again);
      }}
    />
  );
}

/** The word has to come from the server, and it didn't. */
export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <Stopped
      title="Couldn’t get the word"
      why="Check your connection and try again."
      action="Try again"
      onAction={onRetry}
    />
  );
}

function Stopped({
  title,
  why,
  action,
  onAction,
}: {
  title: string;
  why: string;
  action: string;
  onAction: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {title}
      </h1>
      <p class="muted">{why}</p>
      <button type="button" class="button button--primary button--wide" onClick={onAction}>
        {action}
      </button>
    </main>
  );
}
