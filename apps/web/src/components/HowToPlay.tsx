import type { RefObject } from 'preact';
import { Tile, type TileState } from '@two-down/ui';

const HAND = 'DOLPHINEARS';
const HINT: { letter: string; state: TileState }[] = [
  { letter: 'H', state: 'right' },
  { letter: 'A', state: 'right' },
  { letter: 'R', state: 'right' },
  { letter: 'E', state: 'present' },
];

/**
 * How to play, as a sheet over the start screen. A native modal dialog: it
 * keeps focus inside, Escape closes it, and focus goes back to the button
 * that opened it. The sample tiles are the ruleset's HARVEST / DOLPHIN game.
 */
export function HowToPlay({
  dialogRef,
  length,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  /** Today's word length, so the steps say 7 or 8. */
  length: number;
}) {
  const close = () => {
    dialogRef.current?.close();
  };
  return (
    <dialog ref={dialogRef} class="sheet" aria-labelledby="howto-title">
      <div class="sheet-body">
        <div class="sheet-head">
          <h2 id="howto-title" class="sheet-title">
            How to play
          </h2>
          <button type="button" class="sheet-close" aria-label="Close" onClick={close}>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <ol class="howto-steps">
          <li>
            <h3>You each have a secret word</h3>
            <p>Same length, {length} letters, but different words. You can’t see yours.</p>
            <div class="howto-tiles" aria-hidden="true">
              {Array.from({ length }, (_, i) => (
                <Tile key={i} letter="" variant="open" small />
              ))}
            </div>
          </li>
          <li>
            <h3>You hold your partner’s letters</h3>
            <p>
              Your 11 tiles are every letter of their word, mixed with 4 extra decoy letters. They
              hold yours.
            </p>
            <div class="howto-tiles" aria-hidden="true">
              {Array.from(HAND, (letter, i) => (
                <Tile key={i} letter={letter} small />
              ))}
            </div>
          </li>
          <li>
            <h3>Spell a hint, or guess yours</h3>
            <p>
              Each turn, spell any real word from your tiles as a hint for them. It can be any
              length from 3 letters up, not just {length}. Or guess your own word. A guess gets no
              colors: it’s right or it isn’t.
            </p>
          </li>
          <li>
            <h3>Hints light up their word</h3>
            <p>
              Teal is the right spot, orange is in the word, grey is not. Solve both words within 9
              turns.
            </p>
            <div class="howto-tiles" aria-hidden="true">
              {HINT.map(({ letter, state }) => (
                <Tile key={letter} letter={letter} state={state} small />
              ))}
            </div>
          </li>
        </ol>
        <button type="button" class="button button--primary button--wide" onClick={close}>
          Got it
        </button>
      </div>
    </dialog>
  );
}
