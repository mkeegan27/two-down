import {
  applyMove,
  colorWord,
  currentSeat,
  newGame,
  partnerOf,
  viewFor,
  type MoveError,
} from '@two-down/game';
import { Tile } from '@two-down/ui';
import type { TargetedPointerEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Keyboard, ShuffleButton } from '../components/Keys';
import { WordPanel } from '../components/WordPanel';
import { checkWords } from '../lib/api';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { knowledge } from '../lib/knowledge';
import { reducedMotion } from '../lib/motion';
import { STATE_OF } from '../lib/tile-state';
import { useTyping } from '../lib/typing';
import { draft } from '../store';
import {
  clearDraft,
  connect,
  deal,
  full,
  give,
  hint,
  hold,
  lag,
  motion,
  mySize,
  online,
  partner,
  pickUp,
  putOnTable,
  release,
  restart,
  seat,
  sending,
  sharedNow,
  stage,
  takeBack,
  turns,
  type Hint,
} from './room';
import { onReceiver, positionAt, TILE_GAP, tileSize } from './track';

const NAMES = { 1: 'Sam', 2: 'Maya' } as const;
/** The sample game: never a real puzzle. */
const PUZZLE = {
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ] as [{ word: string; decoys: string }, { word: string; decoys: string }],
};

const REFUSALS: Partial<Record<MoveError, string>> = {
  'too-short': 'Hints need more letters than that.',
  'not-a-word': 'That’s not a word we know. Try another.',
  'gives-away-secret': 'That gives their word away.',
  'already-played': 'You’ve played that one.',
};

function gameNow() {
  return { ...newGame(PUZZLE, { maxTurns: null }), turns: turns.value };
}

export function Slide() {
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
  if (!seat.value) {
    return <Plain title="Connecting…" />;
  }
  if (stage.value) return <Table />;
  if (!partner.value && turns.value.length === 0) {
    return (
      <Plain title="Now open this page on the other phone">
        <p class="muted">
          {online.value ? 'It connects by itself. Leave this one open.' : 'Reconnecting…'}
        </p>
      </Plain>
    );
  }
  return <Hinting />;
}

function Plain({ title, children }: { title: string; children?: preact.ComponentChildren }) {
  return (
    <main class="screen handoff slide-plain">
      <h1 class="screen-title">{title}</h1>
      {children}
    </main>
  );
}

/** A turn of the game, cut down to hints. The real panels, keys and motion. */
function Hinting() {
  const me = seat.value ?? 1;
  const them = partnerOf(me);
  const played = turns.value;
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  useTyping();
  useLayoutEffect(() => {
    deal(viewFor(gameNow(), me));
  }, [played, me]);

  const v = viewFor(gameNow(), me);
  const theirs = v.words[them] ?? '';
  const mine = v.lengths[me];
  const by = (s: 1 | 2) => played.filter((t): t is Hint => t.seat === s);
  const forMe = by(them);
  const forThem = by(me);
  const word = draftWord(draft.value);
  const colors = colorWord(word, theirs);
  const myTurn = currentSeat(gameNow()) === me;
  const fresh = played.at(-1)?.seat === them ? 1 : 0;

  const slide = async () => {
    setChecking(true);
    try {
      const result = applyMove(
        gameNow(),
        me,
        { kind: 'hint', word },
        await checkWords(word ? [word] : ['a']),
      );
      if (!result.ok) {
        setNotice(REFUSALS[result.error] ?? 'That one can’t be played.');
        return;
      }
      setNotice(null);
      clearDraft();
      putOnTable(word, theirs);
    } catch {
      setNotice('Couldn’t check that word. Try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <main class="screen turn">
      <h1 class={`turn-title seat-mark seat-mark--${myTurn ? me : them}`}>
        {myTurn ? 'Your turn' : `${NAMES[them]}’s turn`}
      </h1>
      <WordPanel
        id="mine"
        title="Your word"
        owner={me}
        giver={them}
        size="big"
        length={mine}
        facts={knowledge(mine, forMe)}
        clues={forMe}
        fresh={fresh}
        before={knowledge(mine, forMe.slice(0, forMe.length - fresh))}
        cluesLabel={`Hints from ${NAMES[them]}`}
      />
      <WordPanel
        id="theirs"
        title={`${NAMES[them]}’s word`}
        owner={them}
        giver={me}
        size="small"
        length={theirs.length}
        facts={knowledge(theirs.length, forThem)}
        ghost={theirs}
        clues={forThem}
        cluesLabel={`Hints you gave ${NAMES[them]}`}
        input={{
          word,
          colors,
          slots: v.hand.length,
          open: true,
          active: true,
          label: word ? `Your hint: ${describeRow(word, colors)}` : 'Your hint',
          onActivate: () => undefined,
        }}
      />
      <div class="controls">
        {notice && (
          <p class="notice" role="alert">
            {notice}
          </p>
        )}
        {!notice && !partner.value && (
          <p class="notice notice--quiet" role="status">
            The other phone isn’t connected.
          </p>
        )}
        <Keyboard hinting hand={v.hand} letters={new Map()} />
        <div class="controls-actions">
          <ShuffleButton />
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={!myTurn || checking}
            onClick={() => void slide()}
          >
            {!myTurn
              ? `Waiting for ${NAMES[them]}`
              : word
                ? `Slide ${upper(word)} to ${NAMES[them]}`
                : 'Spell a hint to slide'}
          </button>
        </div>
        {played.length > 0 && (
          <button type="button" class="button button--text slide-restart" onClick={restart}>
            Start over on both phones
          </button>
        )}
      </div>
    </main>
  );
}

function words(them: string): Record<NonNullable<typeof stage.value>, [string, string]> {
  return {
    asking: [`Clearing ${them}’s screen…`, 'Keep the phones apart until it’s clear.'],
    ready: [
      'Set your phones side by side',
      `Both screens are clear. Push the tiles off the edge nearest ${them}.`,
    ],
    given: [`${them} has your hint`, 'Pick up your phone before you go back to your game.'],
    watching: [
      `${them} has a hint for you`,
      'Your screen is clear. Set your phones side by side, the same way up.',
    ],
    got: [`A hint from ${them}`, 'Pick up your phone before you go back to your game.'],
    changed: [
      `${them} is changing the hint`,
      'Pick up your phone before you go back to your game.',
    ],
  };
}

/**
 * The cleared screen: only the hint, which both players may see. The row's
 * tiles are drawn from the shared position on every frame, on both phones.
 */
function Table() {
  const now = stage.value;
  const them = NAMES[partnerOf(seat.value ?? 1)];
  const mine = sending();
  const h = hint.value;
  const rowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fingerRef = useRef<{ id: number; from: number; path: { x: number; t: number }[] } | null>(
    null,
  );
  const [still, setStill] = useState(true);
  useEffect(() => {
    headingRef.current?.focus();
  }, [now]);

  const me = mySize();
  const you = partner.value ?? me;
  const screens = mine
    ? { mine: me.width, theirs: you.width }
    : { mine: you.width, theirs: me.width };
  const letters = h?.word.length ?? 1;
  const size = tileSize(letters, screens);
  const lane = Math.round(Math.min(me.height, you.height) * 0.45);

  useLayoutEffect(() => {
    let frame = 0;
    const draw = () => {
      const row = rowRef.current;
      if (row) {
        const s = positionAt(motion.value, sharedNow());
        const x = mine
          ? s
          : stage.value === 'got' && motion.value.kind === 'rest'
            ? 0
            : onReceiver(s, screens);
        row.style.transform = `translateX(calc(-50% + ${x.toFixed(2)}px))`;
        // Off this screen altogether, or moving at all.
        row.style.visibility =
          Math.abs(x) > me.width / 2 + (letters * (size + TILE_GAP)) / 2 ? 'hidden' : 'visible';
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  if (!now || !h) return null;
  const [title, text] = words(them)[now];
  const ready = now === 'ready';
  const done = now === 'given' || now === 'got' || now === 'changed';

  /** How fast the finger was going over its last moments, in px per ms. */
  const speed = () => {
    const path = fingerRef.current?.path ?? [];
    const last = path.at(-1);
    const first = path.find((p) => last && last.t - p.t <= 80);
    return last && first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
  };
  const down = (e: TargetedPointerEvent<HTMLElement>) => {
    if (!ready || fingerRef.current || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingerRef.current = {
      id: e.pointerId,
      from: e.clientX - positionAt(motion.value, sharedNow()),
      path: [{ x: e.clientX, t: e.timeStamp }],
    };
    setStill(false);
  };
  const move = (e: TargetedPointerEvent<HTMLElement>) => {
    const f = fingerRef.current;
    if (f?.id !== e.pointerId || stage.value !== 'ready') return;
    f.path = [...f.path.slice(-11), { x: e.clientX, t: e.timeStamp }];
    hold(e.clientX - f.from, speed());
  };
  const up = (e: TargetedPointerEvent<HTMLElement>) => {
    const f = fingerRef.current;
    if (f?.id !== e.pointerId) return;
    const last = f.path.at(-1);
    // A finger that stopped before it lifted isn't pushing any more.
    const v = last && e.timeStamp - last.t < 100 ? speed() : 0;
    fingerRef.current = null;
    if (stage.value !== 'ready') return;
    release((last?.x ?? f.from) - f.from, v);
    if (motion.value.kind === 'glide' && motion.value.to === 0) setStill(true);
  };

  return (
    <main
      class="slide-table"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div class="slide-words">
        <h1 class="screen-title" ref={headingRef} tabIndex={-1}>
          {title}
        </h1>
        <p class="muted">{text}</p>
      </div>
      {now !== 'changed' && (
        <div class="slide-lane" style={{ bottom: `${lane}px` }}>
          {(mine || now === 'got') && (
            <p class="visually-hidden">{describeRow(h.word, h.colors)}</p>
          )}
          <div
            ref={rowRef}
            class={`slide-row${ready && still && !reducedMotion() ? ' slide-row--nudge' : ''}`}
            style={{ '--tile-size': `${size}px`, gap: `${TILE_GAP}px` }}
            aria-hidden="true"
          >
            {Array.from(h.word, (letter, i) => (
              <Tile
                key={i}
                letter={letter}
                state={STATE_OF[h.colors[i] ?? 'grey']}
                pending={mine && still && (now === 'asking' || ready)}
              />
            ))}
          </div>
        </div>
      )}
      <div class="slide-actions">
        {done ? (
          <button type="button" class="button button--primary button--big" onClick={pickUp}>
            I’ve picked it up
          </button>
        ) : (
          mine && (
            <>
              <button
                type="button"
                class="button"
                onClick={() => {
                  give();
                }}
              >
                Send without sliding
              </button>
              <button type="button" class="button button--text" onClick={takeBack}>
                Change the hint
              </button>
            </>
          )
        )}
        {now === 'got' && lag.value !== null && (
          <p class="muted small centered">Phone to phone: {Math.round(lag.value)} ms</p>
        )}
      </div>
    </main>
  );
}
