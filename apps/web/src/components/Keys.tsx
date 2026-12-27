import type { TargetedMouseEvent, TargetedPointerEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { COLOR_NAME, upper } from '../lib/describe';
import { usedSlots } from '../lib/compose';
import type { TileState } from '@two-down/ui';
import { endFlights, reducedMotion, shuffleIn } from '../lib/motion';
import {
  addLetter,
  addGuessLetter,
  announce,
  backspace,
  busy,
  clearAll,
  clearGuess,
  draft,
  shuffleHand,
  tileOrder,
} from '../store';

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
    // The word rows stay: Enter on one plays the word already.
    if (!focused.matches('.word-input')) focused.blur();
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
function onPress(act: () => void) {
  return {
    onMouseDown: leaveNoFocus,
    onPointerDown: (event: TargetedPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || busy.value) return;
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
function Backspace({ wide = true }: { wide?: boolean }) {
  const timerRef = useRef<number>(0);
  const keyRef = useRef<HTMLButtonElement>(null);
  const stop = () => {
    window.clearTimeout(timerRef.current);
    keyRef.current?.classList.remove('key--holding');
  };
  useEffect(() => stop, []);
  const press = onPress(backspace);
  return (
    <button
      ref={keyRef}
      type="button"
      class={wide ? 'key key--wide key--delete' : 'key key--delete'}
      data-key="⌫"
      aria-label="Delete last letter, hold to clear"
      disabled={busy.value}
      {...press}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        press.onPointerDown(event);
        stop();
        event.currentTarget.classList.add('key--holding');
        timerRef.current = window.setTimeout(() => {
          stop();
          clearAll();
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
 * The player's tiles, which work as the keyboard for a hint. A tile that's in
 * the hint leaves a gap, so the rest stay where your thumb expects them.
 * Every turn starts with all of them back. Shuffling moves tiles and gaps
 * alike; each tile keeps its index in the hand (`data-slot`).
 */
export function Hand({ hand }: { hand: readonly string[] }) {
  const used = usedSlots(hand, draft.value);
  const order = tileOrder(hand);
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
            disabled={busy.value}
            {...onPress(() => {
              if (used[i]) announce(`${upper(letter)} is already in your hint.`);
              else addLetter(letter, i);
            })}
          >
            {!used[i] && upper(letter)}
          </button>
        );
      })}
      <Backspace wide={spots < cols * 2} />
    </div>
  );
}

/** Lays the hand's tiles out in a new order. Lives beside the Play button. */
export function ShuffleButton() {
  return (
    <button
      type="button"
      class="button button--icon"
      aria-label="Shuffle tiles"
      disabled={busy.value}
      onMouseDown={leaveNoFocus}
      onClick={shuffleHand}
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

/** A to Z for guessing, each key marked with what the hints say about it. */
export function GuessKeys({
  letters,
  fresh,
}: {
  letters: ReadonlyMap<string, TileState>;
  /** Letters whose color is news this turn: they stamp in when the board shows. */
  fresh?: ReadonlySet<string> | undefined;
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
              onClick={clearGuess}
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
                disabled={busy.value}
                {...onPress(() => {
                  addGuessLetter(letter);
                })}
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

/**
 * Both keyboards, in one box the height of the A to Z one, so switching never
 * moves anything around it. Only one is live; the other waits hidden. On a
 * switch, each hand tile glides between its own spot and its letter's key on
 * the A to Z board, and the keys with no partner fade.
 */
export function Keyboard({
  hinting,
  hand,
  letters,
  fresh,
}: {
  hinting: boolean;
  hand: readonly string[];
  letters: ReadonlyMap<string, TileState>;
  fresh?: ReadonlySet<string> | undefined;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(hinting);
  useLayoutEffect(() => {
    if (shownRef.current === hinting || !boxRef.current) return;
    shownRef.current = hinting;
    morph(boxRef.current);
  }, [hinting]);
  return (
    <div class="keyboard" ref={boxRef}>
      <Layer live={hinting}>
        <Hand hand={hand} />
      </Layer>
      <Layer live={!hinting}>
        <GuessKeys letters={letters} fresh={fresh} />
      </Layer>
    </div>
  );
}

function Layer({ live, children }: { live: boolean; children: preact.ComponentChildren }) {
  return (
    <div class={live ? 'keyboard-layer' : 'keyboard-layer keyboard-layer--idle'} inert={!live}>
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
