import { useState } from 'preact/hooks';
import { giveUp, playMode } from '../store';

/** Ending early takes two taps, so a stray one can't throw the game away. */
export function GiveUp() {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        class="button button--text"
        onClick={() => {
          setAsking(true);
        }}
      >
        Stuck? Reveal the words
      </button>
    );
  }
  return (
    <div class="confirm" role="group" aria-labelledby="give-up-question">
      <p id="give-up-question">
        {playMode.value === 'live'
          ? 'Reveal both words and end today’s game for you both?'
          : 'Reveal both words and end today’s game?'}
      </p>
      <div class="actions">
        <button
          type="button"
          class="button button--quiet"
          onClick={() => {
            setAsking(false);
          }}
        >
          Keep playing
        </button>
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            setAsking(false);
            giveUp();
          }}
        >
          Reveal
        </button>
      </div>
    </div>
  );
}
