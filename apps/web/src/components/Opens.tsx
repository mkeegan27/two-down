import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

/**
 * Part of a card that isn't always there. The card opens up to make room for
 * it, and closes over it once it's gone, rather than jumping to a new size.
 * What was there when the screen opened is just there.
 */
export function Opens({
  open,
  waiting = false,
  class: look = '',
  children,
}: {
  open: boolean;
  /** Not known yet, so it stays as it was, out of reach, instead of closing only to open again. */
  waiting?: boolean;
  class?: string;
  children: ComponentChildren;
}) {
  // Its words stay on it while it closes, so the last ones are kept.
  const [last, setLast] = useState({ open, children });
  const [mounted, setMounted] = useState(open);
  const box = useRef<HTMLDivElement>(null);
  const showing = waiting ? last.open : open;

  useLayoutEffect(() => {
    if (!waiting) setLast((was) => (open ? { open, children } : { ...was, open }));
  }, [open, waiting, children]);

  useEffect(() => {
    if (showing) {
      setMounted(true);
      return;
    }
    let reopened = false;
    // With Reduce Motion on there are none, and it goes at once.
    const closing = box.current?.getAnimations() ?? [];
    void Promise.allSettled(closing.map((a) => a.finished)).then(() => {
      if (!reopened) setMounted(false);
    });
    return () => {
      reopened = true;
    };
  }, [showing]);

  return (
    <div ref={box} class={`opens ${showing ? 'opens--open' : ''} ${look}`} inert={!open}>
      <div class="opens-clip">
        {(showing || mounted) && <div class="opens-in">{open ? children : last.children}</div>}
      </div>
    </div>
  );
}
