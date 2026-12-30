import type { ComponentChildren, TargetedMouseEvent, TargetedPointerEvent } from 'preact';
import type { ReadonlySignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { COLOR_NAME, upper } from '../lib/describe';
import type { TileState } from '@two-down/ui';
import { endFlights, reducedMotion, shuffleIn } from '../lib/motion';

/**
 * The keyboards, for any game: a hand of tiles, A to Z, or both in one box.
 * They know how keys look, feel and move. What a press does comes from the
 * screen, as `KeyActions`. 2 Down's own are in `Keys.tsx`.
 */
export interface KeyActions {
  /** A letter was pressed, on tile `slot` when it came from a hand. */
  letter: (letter: string, slot?: number) => void;
  /** Takes back the last letter. */
  back: () => void;
  /** Takes back all of them. */
  clear: () => void;
  /** While this is on, the keys do nothing: a move is being played. */
  resting: ReadonlySignal<boolean>;
}

const STATE_NAME: Record<TileState, string> = {
  right: COLOR_NAME.green,
  present: COLOR_NAME.yellow,
  absent: COLOR_NAME.grey,
};

/**
 * For the mouse: clicking a key leaves no focus behind, so Enter on a computer
 * plays the word and doesn't press that key again. It also takes focus off
 * whatever had it, as a click would. Tab still reaches every key, and a key
 * that's already focused stays so.
 */
export function leaveNoFocus(event: TargetedMouseEvent<HTMLButtonElement>) {
  event.preventDefault();
  const focused = document.activeElement;
  if (focused instanceof HTMLButtonElement && focused !== event.currentTarget) {
    // The lines being typed into stay: Enter on one plays the word already.
    if (!focused.matches('[data-line]')) focused.blur();
  }
}

/** The key whose press has already counted, so the click that ends it doesn't count again. */
let pressed: EventTarget | null = null;

/**
 * Makes a key act the moment it's touched, like a phone's own keyboard.
 * Browsers only send a click when one finger goes down and up in one spot, so
 * typing fast, with a second thumb landing before the first lifts, would lose
 * letters. A click with no touch before it (a screen reader, Enter on a
 * focused key) still counts.
 */
function onPress(act: () => void, resting: ReadonlySignal<boolean>) {
  return {
    onMouseDown: leaveNoFocus,
    onPointerDown: (event: TargetedPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || resting.value) return;
      pressed = event.currentTarget;
      act();
    },
    onKeyDown: () => {
      pressed = null;
    },
    onClick: (event: TargetedMouseEvent<HTMLButtonElement>) => {
      if (pressed !== event.currentTarget) act();
      pressed = null;
    },
  };
}

/** How long a press on delete has to last before it clears everything. */
const HOLD_MS = 600;

/**
 * Press to take back the last letter. Hold to take them all back: after a
 * moment the key fills from the left, and once it's full the word clears.
 * Letting go early is just a tap. On a hardware keyboard, Backspace repeats.
 */
function Backspace({ keys, wide = true }: { keys: KeyActions; wide?: boolean }) {
  const timerRef = useRef<number>(0);
  const keyRef = useRef<HTMLButtonElement>(null);
  const stop = () => {
    window.clearTimeout(timerRef.current);
    keyRef.current?.classList.remove('key--holding');
  };
  useEffect(() => stop, []);
  const press = onPress(keys.back, keys.resting);
  return (
    <button
      ref={keyRef}
      type="button"
      class={wide ? 'key key--wide key--delete' : 'key key--delete'}
      data-key="⌫"
      aria-label="Delete last letter, hold to clear"
      disabled={keys.resting.value}
      {...press}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        press.onPointerDown(event);
        stop();
        event.currentTarget.classList.add('key--holding');
        timerRef.current = window.setTimeout(() => {
          stop();
          keys.clear();
        }, HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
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
 * A hand of tiles, which works as a keyboard. A tile that's in play leaves a
 * gap, so the rest stay where your thumb expects them. Shuffling moves tiles
 * and gaps alike; each tile keeps its index in the hand (`data-slot`). Call
 * `notePlaces` in `lib/motion.ts` before changing `order`, and they're carried over.
 */
export function TileKeys({
  hand,
  used,
  order,
  keys,
  onUsed,
}: {
  hand: readonly string[];
  /** Which of them are in play. */
  used: readonly boolean[];
  /** The tile shown in each spot, left to right. */
  order: readonly number[];
  keys: KeyActions;
  /** The gap a tile left was pressed. */
  onUsed: (letter: string) => void;
}) {
  const layout = order.join();
  useLayoutEffect(shuffleIn, [layout]);
  // Tiles and delete share two even rows. With a spot to spare, delete takes it too.
  const spots = hand.length + 1;
  const cols = Math.ceil(spots / 2);
  return (
    <div
      class="keys keys--hand"
      role="group"
      aria-label="Your tiles"
      style={{ '--hand-cols': cols }}
    >
      {order.map((i) => {
        const letter = hand[i] ?? '';
        // One button either way, so whoever pressed the tile keeps their place.
        return (
          <button
            key={i}
            type="button"
            class={used[i] ? 'key-slot' : 'key'}
            data-key={used[i] ? undefined : letter}
            data-slot={used[i] ? undefined : i}
            data-spot={i}
            aria-label={used[i] ? `${upper(letter)}, used` : undefined}
            aria-disabled={used[i]}
            disabled={keys.resting.value}
            {...onPress(() => {
              if (used[i]) onUsed(letter);
              else keys.letter(letter, i);
            }, keys.resting)}
          >
            {!used[i] && upper(letter)}
          </button>
        );
      })}
      <Backspace keys={keys} wide={spots < cols * 2} />
    </div>
  );
}

/** Lays the hand's tiles out in a new order. Lives beside the Play button. */
export function ShuffleKey({
  onShuffle,
  resting,
}: {
  onShuffle: () => void;
  resting: ReadonlySignal<boolean>;
}) {
  return (
    <button
      type="button"
      class="button button--icon"
      aria-label="Shuffle tiles"
      disabled={resting.value}
      onMouseDown={leaveNoFocus}
      onClick={onShuffle}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M3 7h3.5c2 0 3.2.9 4.3 2.6l2.4 4.8c1.1 1.7 2.3 2.6 4.3 2.6H21M3 17h3.5c1.4 0 2.4-.4 3.3-1.3M14.2 8.3c.9-.9 1.9-1.3 3.3-1.3H21M18 4l3 3-3 3M18 14l3 3-3 3"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  );
}

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

/** A to Z, each key marked with what's known about its letter. */
export function LetterKeys({
  letters,
  fresh,
  keys,
}: {
  letters: ReadonlyMap<string, TileState>;
  /** Letters whose color is news this turn: they stamp in when the board shows. */
  fresh?: ReadonlySet<string> | undefined;
  keys: KeyActions;
}) {
  return (
    <div class="keys keys--guess" role="group" aria-label="Letters">
      {ROWS.map((row, r) => (
        <div key={row} class="keys-row">
          {r === 2 && (
            <button
              type="button"
              class="key key--wide key--small-text"
              onMouseDown={leaveNoFocus}
              onClick={keys.clear}
            >
              Clear
            </button>
          )}
          {Array.from(row).map((letter) => {
            const state = letters.get(letter);
            return (
              <button
                key={letter}
                type="button"
                class={`key${state ? ` key--${state}` : ''}${fresh?.has(letter) ? ' key--fresh' : ''}`}
                data-key={letter}
                aria-label={state ? `${upper(letter)}, ${STATE_NAME[state]}` : upper(letter)}
                disabled={keys.resting.value}
                {...onPress(() => {
                  keys.letter(letter);
                }, keys.resting)}
              >
                {upper(letter)}
              </button>
            );
          })}
          {r === 2 && <Backspace keys={keys} />}
        </div>
      ))}
    </div>
  );
}

/**
 * The box a game's keyboard goes in, the height of the A to Z one. With both a
 * hand and A to Z, only one is live and the other waits hidden, so switching
 * never moves anything around them. On a switch, each hand tile glides between
 * its own spot and its letter's key on the A to Z board, and the keys with no
 * partner fade. The live one is where tiles fly from and back to.
 */
export function Keyboards({
  showing,
  tiles,
  letters,
}: {
  showing: 'tiles' | 'letters';
  /** A `TileKeys`, if the game has a hand. */
  tiles?: ComponentChildren;
  /** A `LetterKeys`, if it has A to Z. */
  letters?: ComponentChildren;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(showing);
  useLayoutEffect(() => {
    if (shownRef.current === showing || !boxRef.current) return;
    shownRef.current = showing;
    morph(boxRef.current);
  }, [showing]);
  return (
    <div class="keyboard" ref={boxRef}>
      {tiles && <Layer live={showing === 'tiles'}>{tiles}</Layer>}
      {letters && <Layer live={showing === 'letters'}>{letters}</Layer>}
    </div>
  );
}

function Layer({ live, children }: { live: boolean; children: ComponentChildren }) {
  return (
    <div
      class={live ? 'keyboard-layer' : 'keyboard-layer keyboard-layer--idle'}
      data-keys={live ? 'live' : undefined}
      inert={!live}
    >
      {children}
    </div>
  );
}

const GLIDE_MS = 320;
const GLIDE = {
  duration: GLIDE_MS,
  easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
};

/** A key at the size of `box`, still taking up its own `spot`, so its neighbors stay put. */
function sized(box: DOMRect, spot: DOMRect): Keyframe {
  return {
    minWidth: `${box.width}px`,
    maxWidth: `${box.width}px`,
    height: `${box.height}px`,
    marginRight: `${spot.width - box.width}px`,
    marginBottom: `${spot.height - box.height}px`,
  };
}

/**
 * Called once the new keyboard is in place. Measures where each of its keys
 * came from on the old one and plays them back from there (FLIP). A key changes
 * its real size on the way, because scaling it would stretch its letter and
 * corners.
 */
function morph(root: HTMLElement): void {
  endFlights();
  const live = root.querySelector<HTMLElement>('.keyboard-layer:not(.keyboard-layer--idle)');
  const old = root.querySelector<HTMLElement>('.keyboard-layer--idle');
  if (!live || !old) return;

  // Where the old keys are now, which is mid-glide if the last switch isn't done.
  const from = new Map<string, { source: HTMLElement; a: DOMRect; look: Keyframe }>();
  for (const el of old.querySelectorAll<HTMLElement>('[data-key]')) {
    const key = el.dataset.key ?? '';
    if (from.has(key)) continue;
    const { backgroundColor, color, fontSize, opacity } = getComputedStyle(el);
    from.set(key, {
      source: el,
      a: el.getBoundingClientRect(),
      look: { backgroundColor, color, fontSize, opacity },
    });
  }
  for (const a of root.getAnimations({ subtree: true })) a.cancel();
  if (reducedMotion()) return;

  const matched = new Set<HTMLElement>();

  // All measured before any of them moves.
  const keys = Array.from(live.querySelectorAll<HTMLElement>('[data-key]'), (el) => ({
    el,
    b: el.getBoundingClientRect(),
  }));

  for (const { el, b } of keys) {
    const twin = from.get(el.dataset.key ?? '');
    if (!twin) {
      el.animate(
        [
          { opacity: 0, transform: 'scale(0.85)' },
          { opacity: 1, transform: 'none' },
        ],
        { ...GLIDE, delay: 120, fill: 'backwards' },
      );
      continue;
    }
    const { source, a, look } = twin;
    // One after another, counting only the keys that glide, so the last ones don't lag.
    const delay = matched.size * 8;
    matched.add(source);
    el.animate(
      [
        {
          transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)`,
          ...sized(a, b),
          ...look,
        },
        { transform: 'none', ...sized(b, b) },
      ],
      { ...GLIDE, delay, fill: 'backwards' },
    );
  }

  // The old board stays visible just long enough for its spare keys to fade.
  // Keys that flew across are already gone: their twins are in the air.
  old.classList.add('keyboard-layer--leaving');
  const fades = Array.from(old.querySelectorAll<HTMLElement>('[data-key], .key-slot, .key'), (el) =>
    el.animate(
      matched.has(el) ? [{ opacity: 0 }, { opacity: 0 }] : [{ opacity: 1 }, { opacity: 0 }],
      {
        duration: matched.has(el) ? GLIDE_MS : 160,
        fill: 'forwards',
      },
    ),
  );
  void Promise.all(fades.map((f) => f.finished)).then(
    () => {
      old.classList.remove('keyboard-layer--leaving');
      for (const f of fades) f.cancel();
    },
    () => {
      old.classList.remove('keyboard-layer--leaving');
    },
  );
}
