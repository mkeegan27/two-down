import { useEffect, useRef, useState } from 'preact/hooks';
import { fetchUpdatesOpen, signUpForUpdates } from '../lib/api';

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
          : 'Couldn’t sign you up. Try again.',
    );
  }

  const close = () => sheet.current?.close();
  return (
    <>
      <button
        type="button"
        class="button"
        onClick={() => {
          setState('asking');
          setProblem(null);
          sheet.current?.showModal();
        }}
      >
        Want more?
      </button>
      <dialog ref={sheet} class="sheet" aria-labelledby="updates-title">
        <div class="sheet-body">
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
                We’re looking to add more content soon. Give us your email if you want to be
                notified.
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
                  class="button button--primary button--wide"
                  disabled={state === 'sending'}
                >
                  {state === 'sending' ? 'Signing you up…' : 'Notify me'}
                </button>
                <p id="updates-terms" class="muted small">
                  We’ll only email you about what’s new in 2 Down, and you can unsubscribe any time.
                  If 2 Down gets a new owner, this list may go to them.{' '}
                  <a href="/privacy">Privacy</a>
                </p>
              </form>
              <button type="button" class="button button--text" onClick={close}>
                Not now
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
