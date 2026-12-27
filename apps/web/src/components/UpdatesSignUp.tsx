import { useEffect, useRef, useState } from 'preact/hooks';
import { Doing } from './GoButton';
import { fetchUpdatesOpen, signUpForUpdates } from '../lib/api';
import { unlessFull } from '../lib/describe';
import { closeSheet, openSheet, Sheet } from './Sheet';
import { PageLink } from './PageLink';

/** Whether the site takes sign-ups, asked once per visit. */
let asked: Promise<boolean> | undefined;

/**
 * For a pair who've run out of extra games: a button, and the sheet it opens
 * to leave an email address and hear when there's more. Not drawn until the site says
 * it's taking sign-ups.
 */
export function UpdatesSignUp() {
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const sentTitle = useRef<HTMLHeadingElement>(null);
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [state, setState] = useState<'asking' | 'sending' | 'sent'>('asking');

  useEffect(() => {
    let here = true;
    asked ??= fetchUpdatesOpen().catch(() => {
      asked = undefined;
      return false;
    });
    void asked.then((yes) => {
      if (here) setOpen(yes);
    });
    return () => {
      here = false;
    };
  }, []);

  // The form it replaces had the focus.
  useEffect(() => {
    if (state === 'sent') sentTitle.current?.focus();
  }, [state]);

  if (!open) return null;

  async function submit() {
    setState('sending');
    setProblem(null);
    const result = await signUpForUpdates(email);
    if (result === 'sent') {
      setState('sent');
      return;
    }
    setState('asking');
    setProblem(
      result === 'bad-email'
        ? 'That doesn’t look like an email address. Check it and try again.'
        : result === 'wait'
          ? 'Too many tries. Wait a minute, then try again.'
          : `Couldn’t sign you up. ${unlessFull('Try again.')}`,
    );
  }

  const close = () => {
    closeSheet(sheet.current);
  };
  return (
    <>
      <button
        type="button"
        class="button"
        onClick={() => {
          setState('asking');
          setProblem(null);
          openSheet(sheet.current);
        }}
      >
        Want more?
      </button>
      <Sheet dialogRef={sheet} labelledBy="updates-title">
        {state === 'sent' ? (
          <>
            <h2 id="updates-title" ref={sentTitle} tabIndex={-1} class="sheet-title">
              Check your inbox
            </h2>
            <p>
              We sent an email to <strong class="updates-address">{email.trim()}</strong>. Tap the
              link in it to finish signing up. If you don’t see it, look in spam.
            </p>
            <button type="button" class="button button--wide" onClick={close}>
              Done
            </button>
          </>
        ) : (
          <>
            <h2 id="updates-title" class="sheet-title">
              Can’t get enough?
            </h2>
            <p>
              We’re looking to add more content soon. Give us your email if you want to be notified.
            </p>
            <form
              class="setup-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (state !== 'sending') void submit();
              }}
            >
              <div class="field">
                <label htmlFor="updates-email">Email</label>
                <input
                  id="updates-email"
                  class="text-input"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  aria-invalid={problem !== null}
                  aria-describedby={problem ? 'updates-problem updates-terms' : 'updates-terms'}
                  onInput={(e) => {
                    setEmail(e.currentTarget.value);
                  }}
                />
              </div>
              {problem && (
                <p id="updates-problem" class="status status--error" role="alert">
                  {problem}
                </p>
              )}
              <button
                type="submit"
                class={`button button--primary button--wide${state === 'sending' ? ' button--going' : ''}`}
                disabled={state === 'sending'}
              >
                {state === 'sending' ? <Doing>Signing you up</Doing> : 'Notify me'}
              </button>
              <p id="updates-terms" class="muted small">
                We’ll only email you about what’s new in 2 Down, and you can unsubscribe any time.{' '}
                <PageLink page="privacy">Privacy</PageLink>
              </p>
            </form>
            <button type="button" class="button button--text" onClick={close}>
              Not now
            </button>
          </>
        )}
      </Sheet>
    </>
  );
}
