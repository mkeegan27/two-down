import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import { busy, longWait } from '../store';

/**
 * A button that starts something the server has to answer. It goes down and
 * stays down, in its own color, until there's an answer; past a second, it
 * says what it's doing. Others do nothing meanwhile, and past a second look it.
 */
export function GoButton({
  class: look,
  type = 'button',
  label,
  doing,
  only = false,
  disabled = false,
  onClick,
  children,
}: {
  class: string;
  type?: 'button' | 'submit';
  /** Its name for a screen reader, if its words don't say enough. */
  label?: string;
  /** What it says while it works, like "Sending". */
  doing?: string | undefined;
  /** Whether it's the only thing on the screen that takes time, however it was set off (Enter, say). */
  only?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ComponentChildren;
}) {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return;
    // The press sets off the work straight after this. Once that's done, it comes back up.
    let stop: (() => void) | undefined;
    const timer = setTimeout(() => {
      stop = effect(() => {
        if (!busy.value) setPressed(false);
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [pressed]);

  const going = busy.value && (only || pressed);
  return (
    <button
      type={type}
      class={going ? `${look} button--going` : look}
      aria-label={label}
      // Not `disabled` while it works: that would drop a screen reader's place.
      aria-disabled={going || longWait.value || undefined}
      disabled={disabled}
      onClick={(event) => {
        if (busy.value) {
          // Nor does it send its form again.
          event.preventDefault();
          return;
        }
        setPressed(true);
        onClick?.();
      }}
    >
      {going && longWait.value && doing ? <Doing>{doing}</Doing> : children}
    </button>
  );
}

/** Where the Play button goes while the connection is lost: the one thing that can't be done until it's back. */
export function ReconnectingButton() {
  return (
    <button type="button" class="button button--primary button--going controls-go" disabled>
      <Doing>Reconnecting</Doing>
    </button>
  );
}

/** What a button is doing, with three small blocks stepping in place. */
export function Doing({ children }: { children: string }) {
  return (
    <>
      <span class="doing">{children}</span>
      <span class="steps doing" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </>
  );
}
