import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { pushOn, pushSupport, turnOffPush, turnOnPush } from '../lib/push';
import { announce, notice } from '../store';

/** Turns notifications on or off, or on an iPhone's browser, opens the steps to allow them. */
function useNotify(sheet: RefObject<HTMLDialogElement | null>) {
  const [busy, setBusy] = useState(false);
  const on = pushOn.value;
  async function toggle() {
    if (pushSupport() === 'install-first') {
      sheet.current?.showModal();
      return;
    }
    setBusy(true);
    notice.value = null;
    if (on) {
      await turnOffPush();
      announce('Notifications are off.');
    } else {
      const result = await turnOnPush();
      if (result === 'on') announce('Notifications are on.');
      else if (result === 'blocked')
        notice.value = 'Notifications are blocked. Allow them for 2 Down in your phone’s settings.';
      else notice.value = 'Couldn’t turn on notifications. Try again.';
    }
    setBusy(false);
  }
  return { on, busy, toggle: () => void toggle() };
}

/** The bell beside the keys while you wait: be told when your partner plays. */
export function NotifyBell({ partner }: { partner: string }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const { on, busy, toggle } = useNotify(sheet);
  if (pushSupport() === 'no') return null;
  return (
    <>
      <button
        type="button"
        class="button button--icon notify-bell"
        aria-label={`Notify me when ${partner} plays`}
        aria-pressed={on}
        disabled={busy}
        onClick={toggle}
      >
        <svg
          aria-hidden="true"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2.2 2.2 0 0 0 4 0" />
        </svg>
      </button>
      <HomeScreenSteps dialogRef={sheet} />
    </>
  );
}

/** The same in words, for the screen that waits on an invite. */
export function NotifyLink() {
  const sheet = useRef<HTMLDialogElement>(null);
  const { on, busy, toggle } = useNotify(sheet);
  if (pushSupport() === 'no') return null;
  return (
    <>
      <button type="button" class="button button--text" disabled={busy || on} onClick={toggle}>
        {on ? 'We’ll tell you when they play' : 'Notify me when they play'}
      </button>
      <HomeScreenSteps dialogRef={sheet} />
    </>
  );
}

/** How to allow notifications on an iPhone or iPad. Never rendered anywhere else. */
function HomeScreenSteps({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  if (pushSupport() !== 'install-first') return null;
  const steps = [
    <>
      In the <strong>Share</strong> menu, tap <strong>Add to Home Screen</strong>.
    </>,
    <>
      Open <strong>2 Down</strong> from your Home Screen.
    </>,
    <>Tap the bell there.</>,
  ];
  return (
    <dialog ref={dialogRef} class="sheet" aria-labelledby="install-title">
      <div class="sheet-body">
        <h2 id="install-title" class="sheet-title">
          Know when it’s your turn
        </h2>
        <p>iPhones and iPads only allow this for apps on your Home Screen. You do it once.</p>
        <ol class="install-steps">
          {steps.map((step, i) => (
            <li key={i}>
              <span class="install-step-number" aria-hidden="true">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          class="button button--wide"
          onClick={() => {
            dialogRef.current?.close();
          }}
        >
          Close
        </button>
      </div>
    </dialog>
  );
}
