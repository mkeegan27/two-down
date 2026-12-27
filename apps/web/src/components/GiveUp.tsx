import { partnerOf } from '@two-down/game';
import { useRef, useState } from 'preact/hooks';
import { useKeepFocus } from '../lib/focus';
import { giveUp, keepPlaying, names, playMode, revealAsk, seat, withBot } from '../store';

/**
 * Giving up and seeing both words. Ending early takes two taps, so a stray
 * one can't throw the game away. On two phones it ends the game for both of
 * you, so one asks and the other has to agree.
 */
export function GiveUp({
  label = 'Stuck? Reveal the words',
  onDone,
}: {
  /** The first button's text. */
  label?: string;
  /** Called once the player has backed out, withdrawn an ask, or answered one. */
  onDone?: () => void;
}) {
  const [asking, setAsking] = useState(false);
  // The button and the question take each other's place, and focus goes along.
  const groupRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useKeepFocus(
    asking || (playMode.value === 'live' && revealAsk.value !== null) ? groupRef : buttonRef,
  );
  const done = (act?: () => void) => () => {
    act?.();
    setAsking(false);
    onDone?.();
  };
  // The bot has no say in it.
  const live = playMode.value === 'live' && !withBot.value;
  const me = seat.value;
  const them = names.value[partnerOf(me)];
  const ask = live ? revealAsk.value : null;

  if (ask === me) {
    return (
      <div ref={groupRef} tabIndex={-1} class="confirm" role="group" aria-labelledby="reveal-wait">
        <p id="reveal-wait">Waiting for {them} to agree to reveal the words.</p>
        <div class="actions">
          <button type="button" class="button button--quiet" onClick={done(keepPlaying)}>
            Keep playing
          </button>
        </div>
      </div>
    );
  }

  if (ask !== null) {
    return (
      <div ref={groupRef} tabIndex={-1} class="confirm" role="group" aria-labelledby="reveal-asked">
        <p id="reveal-asked">{them} wants to reveal both words and end this game.</p>
        <div class="actions">
          <button type="button" class="button button--quiet" onClick={done(keepPlaying)}>
            Keep playing
          </button>
          <button type="button" class="button button--primary" onClick={done(giveUp)}>
            Reveal
          </button>
        </div>
      </div>
    );
  }

  if (!asking) {
    return (
      <button
        ref={buttonRef}
        type="button"
        class="button button--text"
        onClick={() => {
          setAsking(true);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <div
      ref={groupRef}
      tabIndex={-1}
      class="confirm"
      role="group"
      aria-labelledby="give-up-question"
    >
      <p id="give-up-question">
        {live
          ? `Ask ${them} to reveal both words and end this game?`
          : 'Reveal both words and end this game?'}
      </p>
      <div class="actions">
        <button type="button" class="button button--quiet" onClick={done()}>
          Keep playing
        </button>
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            // An ask stays open, showing that it's waiting on the partner.
            setAsking(false);
            giveUp();
          }}
        >
          {live ? 'Ask' : 'Reveal'}
        </button>
      </div>
    </div>
  );
}
