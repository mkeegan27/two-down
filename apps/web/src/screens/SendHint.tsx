import { inviteText, partnerOf } from '@two-down/game';
import { InAppWarning } from '../components/InAppWarning';
import { TileRow } from '../components/TileRow';
import { COLOR_NAME } from '../lib/describe';
import { BackButton } from '@two-down/ui';
import { GoButton } from '../components/GoButton';
import { useFocusOnMount } from '../lib/focus';
import { canShare } from '../lib/invite';
import { useNameField } from '../lib/name';
import { backToHint, busy, notice, openingHint, savedTeam, sendHint } from '../store';

/** The hint is spelled: your name, what your friend will get, and Send. */
export function SendHintScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const saved = savedTeam.value;
  const savedName = saved ? saved.names[partnerOf(saved.seat)] : null;
  const [name, setName] = useNameField(saved?.names[saved.seat]);
  const hint = openingHint.value;
  if (!hint) return null;
  const [line, squares] = inviteText(hint.colors).split('\n');

  return (
    <main class="screen setup send-hint">
      <BackButton onClick={backToHint} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Now send it
      </h1>
      <p class="muted">
        {savedName
          ? `You’ll still play with ${savedName} too.`
          : 'Pick a friend you’d like to play with every day.'}
      </p>
      <div class="signed-hint">
        <TileRow word={hint.word} colors={hint.colors} label="Your hint" />
      </div>
      <InAppWarning />
      <form
        class="setup-form send-form"
        onSubmit={(event) => {
          event.preventDefault();
          const by = (event.submitter as HTMLButtonElement | null)?.value;
          void sendHint(name, by === 'link' ? 'link' : 'invite');
        }}
      >
        <div class="field">
          <label htmlFor="send-name">Your name</label>
          <input
            id="send-name"
            class="text-input"
            type="text"
            value={name}
            required
            maxLength={20}
            autoComplete="given-name"
            onInput={(e) => {
              setName(e.currentTarget.value);
            }}
          />
        </div>
        <section class="message" aria-labelledby="message-title">
          <h2 id="message-title" class="section-label muted">
            They’ll get this
          </h2>
          <div class="message-bubble">
            <p>{line}</p>
            <p>
              <span aria-hidden="true">{squares}</span>
              <span class="visually-hidden">
                The colors of your hint, without its letters:{' '}
                {hint.colors.map((c) => COLOR_NAME[c]).join(', ')}.
              </span>
            </p>
            <p class="muted small">{location.host}/hint/…</p>
          </div>
        </section>
        <div class="send-actions">
          {notice.value && (
            <p class="status status--error" role="alert">
              {notice.value}
            </p>
          )}
          <GoButton type="submit" class="button button--primary button--big" doing="Sending">
            {canShare() ? 'Send to a friend' : 'Copy the invite'}
          </GoButton>
          <button type="submit" value="link" class="button button--big" disabled={busy.value}>
            Copy just the link
          </button>
          <p class="muted small">The link works once, for one person.</p>
        </div>
      </form>
    </main>
  );
}
