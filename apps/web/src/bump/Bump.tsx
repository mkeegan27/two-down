import { partnerOf } from '@two-down/game';
import { Tile } from '@two-down/ui';
import type { TargetedPointerEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TileRow } from '../components/TileRow';
import { WordPanel } from '../components/WordPanel';
import { upper } from '../lib/describe';
import { knowledge } from '../lib/knowledge';
import { reducedMotion, straighten, waveAll } from '../lib/motion';
import {
  again,
  askForKnocks,
  burstAt,
  connect,
  fistIn,
  fistOut,
  full,
  knocks,
  mine,
  mySize,
  partner,
  seat,
  sharedNow,
  theirs,
  win,
  won,
} from './room';
import { burstMs, flightAt, tileSize } from './burst';

const NAMES = { 1: 'Sam', 2: 'Maya' } as const;
/** The sample game, never a real puzzle: the word each of them solves. */
const WORDS = { 1: 'dolphin', 2: 'harvest' } as const;
/** Sam's phone goes on the left. Told, not guessed: a page can't feel which side the other is on. */
const SIDE = { 1: 'left', 2: 'right' } as const;
const SOLVED = Array.from({ length: 7 }, () => 'green' as const);

export function Bump() {
  if (full.value) {
    return (
      <Plain title="Two phones are already here">
        <p class="muted">Close the page on one of them, then try again.</p>
        <button type="button" class="button button--primary" onClick={connect}>
          Try again
        </button>
      </Plain>
    );
  }
  if (!seat.value) return <Plain title="Connecting…" />;
  if (won.value) return <Win />;
  if (!partner.value) {
    return (
      <Plain title="Now open this page on the other phone">
        <p class="muted">It connects by itself. Leave this one open.</p>
      </Plain>
    );
  }
  return <LastGuess />;
}

function Plain({ title, children }: { title: string; children?: preact.ComponentChildren }) {
  return (
    <main class="screen handoff bump-plain">
      <h1 class="screen-title">{title}</h1>
      {children}
    </main>
  );
}

/** The last move of the game: Maya has solved, and Sam's guess is spelled and ready. */
function LastGuess() {
  const me = seat.value ?? 1;
  const [going, setGoing] = useState(false);
  const guess = async () => {
    setGoing(true);
    await straighten(true);
    await waveAll();
    win();
  };
  if (me === 2) {
    return (
      <Plain title="Sam’s last guess">
        <TileRow word={WORDS[2]} colors={SOLVED} label="Your word, solved" />
        <p class="muted">You’ve solved yours. Tap Guess on Sam’s phone.</p>
      </Plain>
    );
  }
  return (
    <main class="screen turn">
      <h1 class="turn-title seat-mark seat-mark--1">Your turn</h1>
      <WordPanel
        id="mine"
        title="Your word"
        owner={1}
        giver={2}
        size="big"
        length={7}
        facts={knowledge(7, [])}
        clues={[]}
        cluesLabel="Hints from Maya"
        input={{
          word: WORDS[1],
          slots: 7,
          active: true,
          label: `Guess your word: ${upper(WORDS[1])}`,
          onActivate: () => undefined,
        }}
      />
      <WordPanel
        id="theirs"
        title="Maya’s word"
        owner={2}
        giver={1}
        size="small"
        length={7}
        facts={knowledge(7, [])}
        solved={WORDS[2]}
        clues={[]}
        cluesLabel="Hints you gave Maya"
      />
      <div class="controls">
        <div class="controls-actions">
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={going}
            onClick={() => void guess()}
          >
            Guess
          </button>
        </div>
      </div>
    </main>
  );
}

/**
 * The win. You've each held the letters of the other's word all game; a fist
 * bump sends them home. Both screens draw all the tiles from one shared
 * flight, each showing the part that's over its own glass.
 */
function Win() {
  const me = seat.value ?? 1;
  const them = NAMES[partnerOf(me)];
  const side = SIDE[me];
  const at = burstAt.value;
  const [landed, setLanded] = useState(false);
  const tableRef = useRef<HTMLElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const own = mySize();
  const width = own.width;
  const other = partner.value?.width ?? width;
  const screens = side === 'left' ? { left: width, right: other } : { left: other, right: width };
  // Every tile in the game, wherever it is: Sam holds Maya's word and she holds his.
  const tiles = ([1, 2] as const).flatMap((holder) =>
    Array.from(WORDS[partnerOf(holder)], (letter, i) => ({ letter, i, from: SIDE[holder] })),
  );
  const size = tileSize(7, screens);
  const pressed = mine.value !== null;
  const waitingForMe = theirs.value !== null && !pressed;

  useEffect(() => {
    headingRef.current?.focus();
  }, [landed]);

  useLayoutEffect(() => {
    let frame = 0;
    const still = reducedMotion();
    const draw = () => {
      const ms = at === null ? 0 : still ? Infinity : Math.max(0, sharedNow() - at);
      const all = tilesRef.current?.children ?? [];
      tiles.forEach(({ i, from }, n) => {
        const el = all[n];
        if (!(el instanceof HTMLElement)) return;
        const spot = flightAt(i, 7, from, screens, Math.min(ms, burstMs(7)));
        const x = spot.x + (side === 'left' ? width : 0);
        el.style.transform = `translate(${x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%) rotate(${spot.angle.toFixed(1)}deg) scale(${spot.lift.toFixed(3)})`;
        el.style.zIndex = spot.lift > 1 ? '2' : '1';
        el.style.visibility = x < -size || x > width + size ? 'hidden' : 'visible';
      });
      if (at !== null && ms >= burstMs(7)) setLanded(true);
      else frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, width, other, side]);

  // The knock itself: both tables jump away from where the phones met.
  useEffect(() => {
    if (at === null) return;
    // Phones that can buzz do. iPhones don't let a page do it.
    if ('vibrate' in navigator) navigator.vibrate([35, 640, 12, 40, 12, 40, 12]);
    if (reducedMotion()) return;
    const away = side === 'left' ? -1 : 1;
    tableRef.current?.animate(
      [
        { transform: 'none' },
        { transform: `translateX(${away * 14}px)`, offset: 0.2 },
        { transform: `translateX(${away * -5}px)`, offset: 0.55 },
        { transform: 'none' },
      ],
      { duration: 260, easing: 'ease-out' },
    );
  }, [at, side]);

  const down = (e: TargetedPointerEvent<HTMLElement>) => {
    // Anywhere on the screen counts, the button included.
    if ((e.target as HTMLElement).closest('.button--text') || at !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fistIn();
  };

  const status = !partner.value
    ? `Waiting for ${them}’s phone…`
    : waitingForMe
      ? `${them} is waiting for your fist!`
      : pressed
        ? `Now ${them}…`
        : knocks.value === 'on'
          ? 'Give them a knock, or both press.'
          : 'Then both press.';

  return (
    <main
      ref={tableRef}
      class={`bump-table${pressed && at === null ? ' bump-table--in' : ''}`}
      onPointerDown={down}
      onPointerUp={fistOut}
      onPointerCancel={fistOut}
    >
      <div class="bump-words">
        <h1
          key={landed ? 'after' : 'before'}
          ref={headingRef}
          tabIndex={-1}
          class={landed ? 'screen-title bump-shout' : 'screen-title'}
        >
          {landed ? 'Fist bump!' : at === null ? 'You both got it!' : '\u00a0'}
        </h1>
        <p class="muted">
          {landed
            ? `You solved ${upper(WORDS[me])} together with ${them}.`
            : at === null
              ? `Bring your phones together, ${them}’s on your ${side === 'left' ? 'right' : 'left'}.`
              : '\u00a0'}
        </p>
      </div>

      <div
        class="bump-tiles"
        ref={tilesRef}
        style={{ '--tile-size': `${size}px` }}
        aria-hidden="true"
      >
        {tiles.map(({ letter, i, from }) => (
          <span key={`${from}${i}`} class="bump-tile">
            <Tile letter={letter} state="right" />
          </span>
        ))}
      </div>

      {at === null && (
        <p class={`bump-status${waitingForMe ? ' bump-status--now' : ''}`} role="status">
          {status}
        </p>
      )}

      <div class="bump-actions">
        {landed ? (
          <button type="button" class="button button--primary button--big" onClick={again}>
            Do it again
          </button>
        ) : (
          at === null && (
            <>
              <button
                type="button"
                class="button button--primary button--big"
                // A touch has already counted. This is for a keyboard or a screen reader.
                onClick={(e) => {
                  if (e.detail > 0) return;
                  fistIn();
                  fistOut();
                }}
              >
                Fist bump
              </button>
              {knocks.value === 'ask' && (
                <button
                  type="button"
                  class="button button--text"
                  onClick={() => void askForKnocks()}
                >
                  Try knocking the phones together
                </button>
              )}
            </>
          )
        )}
      </div>
    </main>
  );
}
