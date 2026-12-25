import { BackButton } from '@two-down/ui';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { CodeInput } from '../../components/CodeInput';
import { useFocusOnMount } from '../../lib/focus';
import { go, path } from '../path';
import { Back, HOME } from './Back';
import { connect, dropped, enter, lookIn, party, type PartyDoor } from './connection';
import { Lobby, Over } from './Lobby';
import { Round } from './Round';
import { list } from './words';

const CODE = /^[A-Z]{4}$/;

/**
 * The hint party, for 3 to 8 phones: everyone hints at the same word in
 * secret, and the one player who can't see it guesses. Rules are in
 * `packages/game/src/party.ts`.
 */
export function Party() {
  const raw = path.value.split('/')[3];
  const code = raw?.toUpperCase() ?? null;
  if (code && !CODE.test(code)) return <Gone />;
  return code ? <Door key={code} code={code} /> : <Welcome />;
}

function Welcome() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [code, setCode] = useState('');
  return (
    <main class="screen setup">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Hint party
      </h1>
      <ul class="party-rules">
        <li>One player can’t see the word. Everyone else hints at it, all from the same tiles.</li>
        <li>If two hints match, both cancel out.</li>
        <li>The rest show one at a time, shortest first, with one guess at each.</li>
        <li>Get it, and you score. So does whoever’s hint was showing.</li>
      </ul>
      <NameForm button="Start a party" code={null} />
      <form
        class="setup-form party-code"
        onSubmit={(event) => {
          event.preventDefault();
          go(`${HOME}/${code}`);
        }}
      >
        <div class="field">
          <label htmlFor="party-code">Got a code?</label>
          <CodeInput id="party-code" value={code} onChange={setCode} />
        </div>
        <button type="submit" class="button button--wide" disabled={code.length !== 4}>
          Join a party
        </button>
      </form>
    </main>
  );
}

/** Asks for a name, then joins the party, or starts one if there's no code. */
function NameForm({
  button,
  code,
  onJoined,
}: {
  button: string;
  code: string | null;
  onJoined?: () => void;
}) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);

  async function submit() {
    setWaiting(true);
    setProblem(null);
    const result = await enter(name, code);
    setWaiting(false);
    if ('problem' in result) setProblem(result.problem);
    else if (onJoined) onJoined();
    else go(`${HOME}/${result.code}`);
  }

  return (
    <form
      class="setup-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div class="field">
        <label htmlFor="party-name">Your name</label>
        <input
          id="party-name"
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
      {problem && (
        <p class="status status--error" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" class="button button--primary button--wide" disabled={waiting}>
        {button}
      </button>
    </form>
  );
}

/** A party's address: straight in for a phone that's in it, and a name first for one that isn't. */
function Door({ code }: { code: string }) {
  const [door, setDoor] = useState<PartyDoor | 'gone' | 'offline' | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let current = true;
    const show = (found: PartyDoor | 'gone' | 'offline') => {
      if (current) setDoor(found);
    };
    lookIn(code).then(
      (found) => {
        show(found ?? 'gone');
      },
      () => {
        show('offline');
      },
    );
    return () => {
      current = false;
    };
  }, [code, tries]);
  const again = useCallback(() => {
    setTries((n) => n + 1);
  }, []);

  if (door === null) return <Wait text="Opening the party…" />;
  if (door === 'gone') return <Gone />;
  if (door === 'offline') return <Offline onRetry={again} />;
  if (door.joined) return <Inside code={code} onGone={again} />;
  return <Join code={code} names={door.names} onJoined={again} />;
}

function Join({
  code,
  names,
  onJoined,
}: {
  code: string;
  names: readonly string[];
  onJoined: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <Back />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Join the hint party
      </h1>
      <p class="lede">
        {list(names)} {names.length === 1 ? 'is' : 'are'} here.
      </p>
      <NameForm button="Join" code={code} onJoined={onJoined} />
    </main>
  );
}

function Inside({ code, onGone }: { code: string; onGone: () => void }) {
  useEffect(() => connect(code, onGone), [code, onGone]);
  const view = party.value;
  if (!view) return <Wait text="Opening the party…" />;
  return (
    <>
      {dropped.value && (
        <p class="party-dropped" role="status">
          Not connected. Trying again…
        </p>
      )}
      {view.phase === 'lobby' ? (
        <Lobby code={code} view={view} />
      ) : view.phase === 'over' || !view.round ? (
        <Over code={code} view={view} />
      ) : (
        <Round view={view} round={view.round} />
      )}
    </>
  );
}

function Wait({ text }: { text: string }) {
  return (
    <main class="screen setup" aria-busy="true">
      <Back />
      <p class="muted late" role="status">
        {text}
      </p>
    </main>
  );
}

function Gone() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        This party is over
      </h1>
      <p class="lede">Check the code, or start a new one.</p>
      <button
        type="button"
        class="button button--primary button--wide"
        onClick={() => {
          go(HOME);
        }}
      >
        Start a party
      </button>
    </main>
  );
}

function Offline({ onRetry }: { onRetry: () => void }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <Back />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Couldn’t open the party
      </h1>
      <p class="lede">Check your connection and try again.</p>
      <button type="button" class="button button--primary button--wide" onClick={onRetry}>
        Try again
      </button>
    </main>
  );
}
