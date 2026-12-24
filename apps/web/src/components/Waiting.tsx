import { useEffect, useState } from 'preact/hooks';
import { Mark } from './Mark';

/** After this long, a wait says that it's still going. */
const STILL_TRYING_MS = 4000;

/** Whether something has been waited for long enough to say it's still being tried. */
function useStillTrying(waiting: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setLate(true);
    }, STILL_TRYING_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);
  return waiting && late;
}

/**
 * The words that go with blank blocks. The blocks say it's loading, so at first
 * these are only for screen readers and anyone with Reduce Motion on; if
 * it takes long, everyone sees them. With `shown`, everyone does from the
 * start, for a line with more in it than these.
 */
export function WaitingWords({ first, shown = false }: { first: string; shown?: boolean }) {
  const late = useStillTrying(true);
  return late ? (
    <span>Still trying…</span>
  ) : (
    <span class={shown ? 'late' : 'late moving-only'}>{first}</span>
  );
}

/**
 * A page that can't show its shape yet, because it depends on what comes back:
 * the logo's letters drop down their column until it does.
 */
export function WaitingPage({ children }: { children: string }) {
  const late = useStillTrying(true);
  return (
    <main class="logo-wait late" aria-busy="true">
      <Mark />
      <p class="muted" role="status">
        {late ? 'Still trying…' : children}
      </p>
    </main>
  );
}
