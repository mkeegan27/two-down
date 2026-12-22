import { useEffect, useState } from 'preact/hooks';
import { peekInvite, type InvitePreview } from '../lib/api';
import { TileRow } from '../components/TileRow';
import { InAppWarning } from '../components/InAppWarning';
import { whatNext } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { useNameField } from '../lib/name';
import { partnerOf } from '@two-down/game';
import { busy, goToStart, join, joinCode, notice, savedTeam } from '../store';

/** Opened from a join link: who it's from, your name, and Join. */
export function JoinScreen() {
  // Kept from when the screen opened: joining uses the code up, and the form stays until the game opens.
  const [code] = useState(joinCode.value);
  const [preview, setPreview] = useState<InvitePreview | null | undefined>(undefined);
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    if (!code) return;
    peekInvite(code).then(setPreview, (error: unknown) => {
      setFailure(whatNext(error));
    });
  }, [code]);

  if (!code || preview === null) return <BadLink />;
  if (failure) return <CouldntOpen why={failure} />;
  if (preview === undefined) {
    return (
      <main class="screen setup" aria-busy="true">
        <p class="muted" role="status">
          Opening your invite…
        </p>
      </main>
    );
  }
  if (preview.own) return <OwnInvite />;
  return <JoinForm code={code} preview={preview} />;
}

function JoinForm({ code, preview }: { code: string; preview: InvitePreview }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  // A phone that's already on a team keeps it: this adds a second.
  const saved = savedTeam.value;
  const [name, setName] = useNameField(preview.name ?? saved?.names[saved.seat]);
  const from = preview.from ?? 'Your partner';
  const keeping = saved ? saved.names[partnerOf(saved.seat)] : null;

  return (
    <main class={`screen setup${preview.hint ? ' hint-invite' : ''}`}>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {preview.hint ? `${from} left you a hint` : `${from} invited you`}
      </h1>
      {preview.hint ? (
        <>
          <TileRow word={preview.hint.word} colors={preview.hint.colors} label="Their hint" />
          <p class="lede">
            It’s a clue to your secret word, {preview.length} letters long. Teal is the right spot,
            orange is in the word, grey isn’t.
          </p>
        </>
      ) : (
        <p class="lede">
          {preview.practice
            ? 'A practice game of 2 Down, each on your own phone. It doesn’t count toward your stats.'
            : 'Play 2 Down together, each on your own phone.'}
        </p>
      )}
      <InAppWarning />
      <form
        class="setup-form"
        onSubmit={(event) => {
          event.preventDefault();
          void join(code, name, preview.name !== null);
        }}
      >
        <div class="field">
          <label htmlFor="join-name">Your name</label>
          <input
            id="join-name"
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
        {!preview.practice && keeping && keeping !== from && (
          <p class="muted">You’ll still play with {keeping} too.</p>
        )}
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <button
          type="submit"
          class={`button button--primary ${preview.hint ? 'button--big' : 'button--wide'}`}
          disabled={busy.value}
        >
          {busy.value ? 'Joining…' : preview.hint ? `Play with ${from}` : `Join ${from}`}
        </button>
      </form>
    </main>
  );
}

function BadLink() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        This link doesn’t work
      </h1>
      <p class="lede">It may have expired or been used already. Ask your partner for a new one.</p>
      <Leave />
    </main>
  );
}

/** Opened by whoever sent it, often just to see what it looks like. It isn't used up. */
function OwnInvite() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        This is your own invite
      </h1>
      <p class="lede">Send it to your partner. The game starts when they open it.</p>
      <Leave />
    </main>
  );
}

function CouldntOpen({ why }: { why: string }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Couldn’t open your invite
      </h1>
      <p class="lede">{why}</p>
      <Leave />
    </main>
  );
}

function Leave() {
  return (
    <button
      type="button"
      class="button button--primary button--wide"
      onClick={() => {
        joinCode.value = null;
        goToStart();
      }}
    >
      Go to 2 Down
    </button>
  );
}
