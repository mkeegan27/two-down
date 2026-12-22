import { useEffect, useRef, useState } from 'preact/hooks';
import { fetchPlusOpen, signUpForPlus } from '../lib/api';

/** Whether the site takes sign-ups, asked once per visit. */
let asked: Promise<boolean> | undefined;

/**
 * For a pair who've run out of extra games: a button, and the sheet it opens
 * to leave an email address for 2 Down Plus. Not drawn until the site says
 * it's taking sign-ups.
 */
export function PlusSignUp() {
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const sentTitle = useRef<HTMLHeadingElement>(null);
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [state, setState] = useState<'asking' | 'sending' | 'sent'>('asking');

  useEffect(() => {
    let here = true;
    asked ??= fetchPlusOpen().catch(() => {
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
    const result = await signUpForPlus(email);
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
      <dialog ref={sheet} class="sheet" aria-labelledby="plus-title">
        <div class="sheet-body">
          {state === 'sent' ? (
            <>
              <h2 id="plus-title" ref={sentTitle} tabIndex={-1} class="sheet-title">
                Check your inbox
              </h2>
              <p>
                We sent an email to <strong class="plus-address">{email.trim()}</strong>. Tap the
                link in it to finish signing up. If you don’t see it, look in spam.
              </p>
              <button type="button" class="button button--wide" onClick={close}>
                Done
              </button>
            </>
          ) : (
            <>
              <h2 id="plus-title" class="sheet-title">
                2 Down Plus is coming
              </h2>
              <p>
                It will have every past day, plus more extra games. Leave your email and we’ll tell
                you when it’s ready.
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
                  <label htmlFor="plus-email">Email</label>
                  <input
                    id="plus-email"
                    class="text-input"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={email}
                    aria-invalid={problem !== null}
                    aria-describedby={problem ? 'plus-problem plus-terms' : 'plus-terms'}
                    onInput={(e) => {
                      setEmail(e.currentTarget.value);
                    }}
                  />
                </div>
                {problem && (
                  <p id="plus-problem" class="status status--error" role="alert">
                    {problem}
                  </p>
                )}
                <button
                  type="submit"
                  class="button button--primary button--wide"
                  disabled={state === 'sending'}
                >
                  {state === 'sending' ? 'Signing you up…' : 'Email me when it’s ready'}
                </button>
                <p id="plus-terms" class="muted small">
                  We’ll only email you about 2 Down Plus, and you can unsubscribe any time. If 2
                  Down gets a new owner, this list may go to them. <a href="/privacy">Privacy</a>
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
