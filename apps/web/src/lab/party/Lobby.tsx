import { MAX_PLAYERS, MIN_PLAYERS, type PartyView } from '@two-down/game/party';
import { Tile } from '@two-down/ui';
import { useState } from 'preact/hooks';
import { useFocusOnMount } from '../../lib/focus';
import { busy, notice } from '../../store';
import { go } from '../path';
import { Back, HOME } from './Back';
import { leave, send } from './connection';
import { Scores } from './Scores';
import { describeWinners } from './words';

/** Before the first round: the code to join with, and who's here. */
export function Lobby({ code, view }: { code: string; view: PartyView }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <Back />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Your hint party
      </h1>
      <section class="short-code" aria-labelledby="party-code-title">
        <h2 id="party-code-title" class="section-label">
          Join with this code
        </h2>
        <p class="short-code-tiles">
          <span class="visually-hidden">{Array.from(code).join(' ')}</span>
          {Array.from(code, (letter, i) => (
            <Tile key={i} letter={letter} variant="plain" />
          ))}
        </p>
        <InviteButton code={code} />
      </section>
      <Scores view={view} title="Who’s here" />
      <Go code={code} view={view} button="Start" />
    </main>
  );
}

/** The final scores, and another go with the same people. */
export function Over({ code, view }: { code: string; view: PartyView }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup">
      <Back />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {describeWinners(view.players, view.you)}
      </h1>
      <Scores view={view} title="Final scores" ranked />
      <Go code={code} view={view} button="Play again" />
    </main>
  );
}

/** Start, once there are enough players, with robots to make up the numbers. */
function Go({ code, view, button }: { code: string; view: PartyView; button: string }) {
  const here = view.players.filter((p) => p.here).length;
  const short = MIN_PLAYERS - here;
  return (
    <div class="party-go">
      {notice.value && (
        <p class="notice" role="alert">
          {notice.value}
        </p>
      )}
      {short > 0 && (
        <p class="muted centered">
          {short === 1 ? 'One more player' : `${short} more players`} to start. Robots count.
        </p>
      )}
      <button
        type="button"
        class="button button--primary button--big"
        disabled={busy.value || short > 0}
        onClick={() => {
          send({ type: 'start' });
        }}
      >
        {button}
      </button>
      <button
        type="button"
        class="button"
        disabled={busy.value || view.players.length >= MAX_PLAYERS}
        onClick={() => {
          send({ type: 'add-robot' });
        }}
      >
        Add a robot
      </button>
      <button
        type="button"
        class="button button--text"
        onClick={() => {
          void leave(code).finally(() => {
            go(HOME);
          });
        }}
      >
        Leave the party
      </button>
    </div>
  );
}

/** Sends the party's link. */
function InviteButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === 'function';
  async function invite() {
    const url = `${location.origin}${HOME}/${code}`;
    try {
      if (canShare) await navigator.share({ text: 'Join my hint party.', url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      // They closed the share sheet.
    }
  }
  return (
    <button type="button" class="button" onClick={() => void invite()}>
      {copied ? 'Copied' : canShare ? 'Send a link' : 'Copy the link'}
    </button>
  );
}
