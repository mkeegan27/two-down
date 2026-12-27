import type { CSSProperties } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Tile } from '@two-down/ui';
import { SAMS_HAND, STEPS, YOUR_HAND, type Side, type Step } from '../lib/replay';
import { STATE_OF } from '../lib/tile-state';
import { Rack } from './Rack';
import { closeSheet, openSheet, Sheet } from './Sheet';

/**
 * How to play, as a sheet over the start screen, an invite or a game: a sample
 * game replayed in a few steps, with Sam across the table. It opens as soon as
 * it's rendered, so every time starts from the first step.
 */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState(0);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;

  useLayoutEffect(() => {
    openSheet(dialogRef.current);
  }, []);

  const close = () => {
    closeSheet(dialogRef.current);
  };
  if (!step) return null;
  return (
    <Sheet dialogRef={dialogRef} labelledBy="howto-title" onClose={onClose}>
      <div class="replay">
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
        {/* A new table each step, so its moves play from the start. */}
        <Table key={at} step={step} />
        <div class="replay-say">
          {/* The longest text sets the height, so the buttons stay put from step to step. */}
          {STEPS.map(({ title, text }) => (
            <div key={title} class="replay-size" aria-hidden="true">
              <p class="replay-title">{title}</p>
              <p>{text}</p>
            </div>
          ))}
          <div class="replay-words" aria-live="polite" aria-atomic="true">
            <p class="visually-hidden">
              Step {at + 1} of {STEPS.length}
            </p>
            <h3 class="replay-title">{step.title}</h3>
            <p class="muted">{step.text}</p>
            {step.said && <p class="visually-hidden">{step.said}</p>}
          </div>
        </div>
        <div class="replay-actions">
          <div class="replay-marks" aria-hidden="true">
            {STEPS.map(({ title }, i) => (
              <span key={title} class={i === at ? 'replay-mark replay-mark--on' : 'replay-mark'} />
            ))}
          </div>
          <div class="replay-buttons">
            {at > 0 && (
              <button
                key="back"
                type="button"
                class="button button--big"
                onClick={() => {
                  // Back goes away on the first step, so it can't keep the focus.
                  if (at === 1) nextRef.current?.focus();
                  setAt(at - 1);
                }}
              >
                Back
              </button>
            )}
            <button
              key="next"
              ref={nextRef}
              type="button"
              class="button button--primary button--big"
              onClick={() => {
                if (last) close();
                else setAt(at + 1);
              }}
            >
              {last ? 'Got it' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

/** Between one letter leaving a rack and the next. */
const APART = 130;
/** A hint's first letter leaves after this long, and its last has landed this long after leaving. */
const LEAVES = 350;
const FLIGHT = 780;

/** Both sides of the table: Sam's rack and word above, yours below. */
function Table({ step }: { step: Step }) {
  const ref = useRef<HTMLDivElement>(null);
  const { sam, you, deals } = step;
  // Each player sees the other's word and the letters that spell it. The rest is blank to them.
  const samSees = step.seenBy === 'sam';

  // Each letter of a hint sets off from its own spot on the rack, wherever the screen's size puts it.
  useLayoutEffect(() => {
    const middle = (el: Element) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return [left + width / 2, top + height / 2] as const;
    };
    for (const tile of ref.current?.querySelectorAll<HTMLElement>('[data-from-slot]') ?? []) {
      const rack = tile.dataset.fromRack === 'sam' ? 'far' : 'near';
      const spot = ref.current?.querySelector<HTMLElement>(
        `.replay-side--${rack} [data-slot="${tile.dataset.fromSlot}"]`,
      );
      if (!spot) continue;
      const [x, y] = middle(tile);
      const [fromX, fromY] = middle(spot);
      tile.style.setProperty('--dx', `${fromX - x}px`);
      tile.style.setProperty('--dy', `${fromY - y}px`);
      spot.style.setProperty('--delay', tile.style.getPropertyValue('--delay'));
    }
  }, []);

  return (
    <div ref={ref} class="replay-table" aria-hidden="true">
      <div class="replay-side replay-side--far">
        <Rack
          letters={samSees ? SAMS_HAND : ''}
          drop={deals ? 200 : undefined}
          out={you.now === 'hint' ? you.hint?.slots : undefined}
        />
        <p class="replay-name seat-mark seat-mark--1">Sam’s word</p>
        <Word side={sam} from="you" ghost={!samSees} guessedAt={2000} />
      </div>
      <div class="replay-side replay-side--near">
        <p class="replay-name seat-mark seat-mark--2">Your word</p>
        <Word side={you} from="sam" ghost={samSees} guessedAt={300} />
        <Rack
          letters={samSees ? '' : YOUR_HAND}
          drop={deals === 'both' ? 550 : undefined}
          out={sam.now === 'hint' ? sam.hint?.slots : undefined}
        />
      </div>
    </div>
  );
}

const after = (ms: number): CSSProperties => ({ '--delay': `${ms}ms` });

/** A word as far as it's known, with the hint lined up under it. */
function Word({
  side: { word, known, hint, now },
  from,
  ghost = false,
  guessedAt,
}: {
  side: Side;
  /** Whose rack the hint comes from. */
  from: 'sam' | 'you';
  /** Whether it shows faintly, to the player it isn't secret from. */
  ghost?: boolean;
  /** When the word goes down, in the step that solves it. */
  guessedAt: number;
}) {
  const landed = LEAVES + FLIGHT + APART * ((hint?.word.length ?? 0) - 1);
  return (
    <div class="replay-word">
      <div class="replay-row">
        {Array.from(word, (letter, i) => {
          const shown = known[i];
          // Up from the hint, or down as a guess. A letter the hint already gave stays put.
          const pinned = hint?.colors[i] === 'green';
          const moves =
            now === 'hint'
              ? { class: 'replay-lift', at: landed + 60 * i }
              : now === 'guess' && !pinned
                ? { class: 'replay-guess', at: guessedAt + 110 * i }
                : { class: '', at: 0 };
          return (
            <span key={i} class="replay-spot">
              <Tile letter={ghost ? letter : ''} variant="ghost" />
              {shown && (
                <span class={moves.class} style={after(moves.at)}>
                  <span
                    class={now === 'guess' ? 'replay-hop' : ''}
                    style={after(guessedAt + 1000 + 60 * i)}
                  >
                    <Tile letter={shown} state="right" />
                  </span>
                </span>
              )}
            </span>
          );
        })}
      </div>
      <div class="replay-row">
        {hint &&
          Array.from(hint.word, (letter, i) => (
            <span
              key={i}
              class={now === 'hint' ? 'replay-fly' : ''}
              style={after(LEAVES + APART * i)}
              data-from-rack={from}
              data-from-slot={now === 'hint' ? hint.slots[i] : undefined}
            >
              <Tile letter={letter} state={STATE_OF[hint.colors[i] ?? 'grey']} />
            </span>
          ))}
      </div>
    </div>
  );
}
