import { partnerOf } from '@two-down/game';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isJoinLink, peekInvite, type GoneInvite, type InvitePreview } from '../lib/api';
import { BackButton, Tile } from '@two-down/ui';
import { GoButton } from '../components/GoButton';
import { HowToButton } from '../components/HowToButton';
import { InAppWarning } from '../components/InAppWarning';
import { FarSide, NearSide } from '../components/Table';
import { TileRow } from '../components/TileRow';
import { WaitingPage } from '../components/Waiting';
import { describeKnowledge, describeRow, whatNext } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { canShare, sendInvite } from '../lib/invite';
import { knowledge } from '../lib/knowledge';
import { openHint, sendOff } from '../lib/motion';
import { useNameField } from '../lib/name';
import { STATE_OF } from '../lib/tile-state';
import {
  announce,
  answerInvite,
  closedInvite,
  goToStart,
  join,
  joinCode,
  newHere,
  notice,
  openJoined,
  playWithSomeoneNew,
  savedTeam,
  startSolo,
} from '../store';

/** What the last link opened here said, so coming back from the first turn doesn't ask again. */
let lastPeek: { code: string; preview: InvitePreview } | null = null;

/** Opened from a join link: who it's from and the hint they sent, then a turn to play or a name to join with. */
export function JoinScreen() {
  // Kept from when the screen opened: joining uses the code up, and the form stays until the game opens.
  const [code] = useState(joinCode.value);
  const [preview, setPreview] = useState<InvitePreview | GoneInvite | undefined>(
    lastPeek?.code === code && closedInvite.value !== code ? lastPeek.preview : undefined,
  );
  // Coming back from the first turn, the hint is here already.
  const [known] = useState(preview);
  const closed = closedInvite.value === code;
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    if (!code || (lastPeek?.code === code && !closed)) return;
    peekInvite(code).then(
      (found) => {
        // Tapped again by someone who's in already: straight to the game.
        if ('joined' in found) {
          void openJoined(found.joined);
          return;
        }
        closedInvite.value = null;
        if (!('gone' in found)) lastPeek = { code, preview: found };
        setPreview(found);
      },
      (error: unknown) => {
        setFailure(whatNext(error));
      },
    );
  }, [code, closed]);

  if (!code) return <BadLink />;
  if (failure) return <CouldntOpen why={failure} />;
  if (preview === undefined) {
    return <WaitingPage>Opening your invite</WaitingPage>;
  }
  if ('gone' in preview) {
    if (!preview.from) return <BadLink />;
    return preview.taken ? <Taken from={preview.from} /> : <ExpiredLink from={preview.from} />;
  }
  if (preview.own) return <OwnInvite code={code} preview={preview} />;
  return <JoinForm code={code} preview={preview} landing={preview !== known} />;
}

function JoinForm({
  code,
  preview,
  landing,
}: {
  code: string;
  preview: InvitePreview;
  /** Whether the invite has just been opened, so its hint is still to land. */
  landing: boolean;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  // A phone that's already on a team keeps it: this adds a second.
  const saved = savedTeam.value;
  const [name, setName] = useNameField(preview.name ?? saved?.names[saved.seat]);
  const from = preview.from ?? 'Your partner';
  // Someone with a partner already has a name here, so there's nothing to ask them.
  const known = preview.name === null && !!saved?.names[saved.seat];
  const { hint } = preview;
  // A new friend who tapped a link has nothing here to go back to. Kept from when the screen
  // opened, as joining changes the address and the form stays until the game opens.
  const [canLeave] = useState(() => !(newHere() && isJoinLink()));
  const [firstTime] = useState(newHere);
  // New to the game, with a hint to answer: they play first, and give their name when they send it.
  const playFirst = !!hint && preview.name === null && newHere();

  const seat = preview.seat ?? 2;

  const nameInput = !playFirst && !known && (
    <div class="field">
      <label htmlFor="join-name" class={hint ? '' : `seat-mark seat-mark--${seat}`}>
        Your name
      </label>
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
  );
  const actions = (
    <>
      {notice.value && (
        <p class="status status--error" role="alert">
          {notice.value}
        </p>
      )}
      <GoButton
        type="submit"
        class="button button--primary button--big"
        doing={playFirst ? 'Dealing your tiles' : 'Joining'}
      >
        {hint || known ? `Play with ${from}` : `Join ${from}`}
      </GoButton>
      {firstTime && <HowToButton />}
    </>
  );
  const submit = (event: Event) => {
    event.preventDefault();
    if (playFirst) void answerInvite(code, from);
    else void join(code, name, preview.name !== null);
  };

  if (!hint) {
    return (
      <main class="screen setup table">
        {canLeave && <BackButton onClick={leaveInvite} />}
        <FarSide name={from} seat={partnerOf(seat)} rack="full" />
        <div class="table-middle">
          <h1 ref={headingRef} tabIndex={-1} class="screen-title">
            {from} invited you
          </h1>
          {preview.practice && (
            <p class="muted">
              A practice game of 2 Down, each on your own phone. It doesn’t count toward your stats.
            </p>
          )}
          <InAppWarning />
        </div>
        <form class="table-form" onSubmit={submit}>
          <NearSide seat={seat} rack="empty">
            {nameInput || undefined}
          </NearSide>
          <div class="table-actions">{actions}</div>
        </form>
      </main>
    );
  }
  return (
    <main class="screen setup hint-invite">
      {canLeave && <BackButton onClick={leaveInvite} />}
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {from} left you a hint
      </h1>
      <HintForYou
        hint={hint}
        length={preview.length ?? hint.word.length}
        from={from}
        landing={landing}
      />
      <p class="muted">
        Teal is in the right spot. Orange is in your word, but somewhere else. Grey isn’t in it.
      </p>
      <InAppWarning />
      <form class="setup-form" onSubmit={submit}>
        {nameInput}
        {actions}
      </form>
    </main>
  );
}

/**
 * Their secret word so far, with the hint lined up under it, letter for letter.
 * `landing`, when the invite has just been opened, brings the hint over from its sender.
 */
function HintForYou({
  hint,
  length,
  from,
  landing,
}: {
  hint: NonNullable<InvitePreview['hint']>;
  length: number;
  from: string;
  landing: boolean;
}) {
  const facts = knowledge(length, [hint]);
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (landing && panelRef.current) openHint(panelRef.current);
  }, [landing]);
  return (
    <div
      ref={panelRef}
      class="hint-for-you"
      style={{ '--cols': Math.max(length, hint.word.length) }}
    >
      <h2 class="hint-for-you-label">Your secret word</h2>
      <p>
        <span class="visually-hidden">
          {length} letters. {describeKnowledge(facts)}
        </span>
        <span class="hint-for-you-row" aria-hidden="true">
          {facts.known.map((letter, i) =>
            letter ? (
              <span key={i} class="hint-for-you-spot" data-stacked>
                <Tile letter="" variant="open" />
                <Tile letter={letter} state="right" data-from={0} data-col={i} />
              </span>
            ) : (
              <Tile key={i} letter="" variant="open" />
            ),
          )}
        </span>
      </p>
      <h2 class="hint-for-you-label">{from}’s hint</h2>
      <p>
        <span class="visually-hidden">{describeRow(hint.word, hint.colors)}</span>
        <span class="hint-for-you-row" aria-hidden="true" data-row={0}>
          {Array.from(hint.word, (letter, i) => (
            <Tile
              key={i}
              letter={letter}
              state={STATE_OF[hint.colors[i] ?? 'grey']}
              data-leaves={`given-${i}`}
              data-arrives={`given-${i}`}
            />
          ))}
        </span>
      </p>
    </div>
  );
}

/** A link that got too old before anyone used it. Something to do while they wait for a new one. */
function ExpiredLink({ from }: { from: string }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup table">
      <BackButton onClick={leaveInvite} />
      <FarSide name={from} seat={1} rack="none" />
      <div class="table-middle">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {from}’s link has expired
        </h1>
        <p class="muted">Ask {from} for a new one. While you wait, try a round on your own.</p>
      </div>
      <NearSide seat={2} rack="full" />
      <div class="table-actions">
        <button type="button" class="button button--primary button--big" onClick={startSolo}>
          Try a round on your own
        </button>
      </div>
    </main>
  );
}

/**
 * The link's been used. That's someone else who got here first, who can invite its sender back and
 * make the two of them a pair, or the one who used it, in a browser that doesn't have their game.
 */
function Taken({ from }: { from: string }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup taken-link">
      <BackButton onClick={leaveInvite} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Someone got here first
      </h1>
      <p class="lede">
        Already playing with {from}? Ask {from} for a new link. It’s under Your team, in the menu on{' '}
        {from}’s start screen.
      </p>
      <p class="lede">If not, leave {from} a hint and you’ll have a game of your own.</p>
      {notice.value && (
        <p class="status status--error" role="alert">
          {notice.value}
        </p>
      )}
      <GoButton
        class="button button--primary button--big"
        doing="Dealing your tiles"
        onClick={() => {
          joinCode.value = null;
          history.replaceState(history.state, '', '/');
          void playWithSomeoneNew();
        }}
      >
        Play with {from}
      </GoButton>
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

/**
 * Opened by whoever sent it, often just to see what it looks like. It isn't used up, so they can
 * send it from here, with the hint that's waiting in it.
 */
function OwnInvite({ code, preview }: { code: string; preview: InvitePreview }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const { hint, name } = preview;
  const theirs = preview.seat ?? 2;
  const mine = partnerOf(theirs);

  async function send() {
    const names = { 1: null, 2: null, [mine]: preview.from };
    const went = await sendInvite({ ...(hint && { hint }), names, seat: mine, invite: code });
    // Closing the share sheet isn't a failure.
    setFailed(!went && !canShare());
    if (!went) return;
    setSent(true);
    announce(canShare() ? 'Invite sent.' : 'Invite copied.');
    if (canShare()) void sendOff();
  }

  const label = canShare()
    ? sent
      ? 'Send it again'
      : `Send to ${name ?? 'a friend'}`
    : sent
      ? 'Copied'
      : 'Copy the invite';
  return (
    <main class="screen setup table own-invite">
      <BackButton onClick={leaveInvite} />
      <FarSide {...(name && { name })} seat={theirs} rack="empty" />
      <div class="table-middle">
        {hint && <TileRow word={hint.word} colors={hint.colors} label="Your hint" sends />}
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          This is your own invite
        </h1>
        <p class="muted">
          {hint
            ? `Your hint is waiting in it. It’s ${name ?? 'your friend'}’s turn as soon as they open it.`
            : `Send it to ${name ?? 'your partner'}. The game starts when they open it.`}
        </p>
      </div>
      <NearSide seat={mine} rack="full" />
      <div class="table-actions">
        {failed && (
          <p class="status status--error" role="alert">
            Couldn’t copy the invite. Try again.
          </p>
        )}
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => void send()}
        >
          {label}
        </button>
      </div>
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

/** To the start screen. The invite isn't used up, so its link still works. */
function leaveInvite() {
  joinCode.value = null;
  goToStart();
}

function Leave() {
  return (
    <button type="button" class="button button--primary button--wide" onClick={leaveInvite}>
      Go to 2 Down
    </button>
  );
}
