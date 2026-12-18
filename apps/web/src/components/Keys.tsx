import { COLOR_NAME, upper } from '../lib/describe';
import { usedSlots } from '../lib/compose';
import type { TileState } from '../Tile';
import { addLetter, addGuessLetter, backspace, busy, clearGuess, draft } from '../store';

const STATE_NAME: Record<TileState, string> = {
  right: COLOR_NAME.green,
  present: COLOR_NAME.yellow,
  absent: COLOR_NAME.grey,
};

function Backspace() {
  return (
    <button
      type="button"
      class="key key--wide"
      aria-label="Delete last letter"
      disabled={busy.value}
      onClick={backspace}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M21 5H9l-7 7 7 7h12zM17 9l-6 6M11 9l6 6"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  );
}

/**
 * The player's tiles, which work as the keyboard for a hint. A tile that's in
 * the hint leaves a gap, so the rest stay where your thumb expects them.
 * Every turn starts with all of them back.
 */
export function Hand({ hand }: { hand: readonly string[] }) {
  const used = usedSlots(hand, draft.value);
  return (
    <div class="keys keys--hand" role="group" aria-label="Your tiles">
      {hand.map((letter, i) =>
        used[i] ? (
          <span key={i} class="key-slot" aria-hidden="true" />
        ) : (
          <button
            key={i}
            type="button"
            class="key"
            disabled={busy.value}
            onClick={() => {
              addLetter(letter, i);
            }}
          >
            {upper(letter)}
          </button>
        ),
      )}
      <Backspace />
    </div>
  );
}

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

/** A to Z for guessing, each key marked with what the hints say about it. */
export function GuessKeys({ letters }: { letters: ReadonlyMap<string, TileState> }) {
  return (
    <div class="keys keys--guess" role="group" aria-label="Letters">
      {ROWS.map((row, r) => (
        <div key={row} class="keys-row">
          {r === 2 && (
            <button type="button" class="key key--wide key--small-text" onClick={clearGuess}>
              Clear
            </button>
          )}
          {Array.from(row).map((letter) => {
            const state = letters.get(letter);
            return (
              <button
                key={letter}
                type="button"
                class={state ? `key key--${state}` : 'key'}
                aria-label={state ? `${upper(letter)}, ${STATE_NAME[state]}` : upper(letter)}
                disabled={busy.value}
                onClick={() => {
                  addGuessLetter(letter);
                }}
              >
                {upper(letter)}
              </button>
            );
          })}
          {r === 2 && <Backspace />}
        </div>
      ))}
    </div>
  );
}
