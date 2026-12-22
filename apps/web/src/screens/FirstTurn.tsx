import { colorWord, partnerOf, type Turn } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GiveUp } from '../components/GiveUp';
import { Keyboard, ShuffleButton } from '../components/Keys';
import { NotifyBell } from '../components/Notify';
import { WaitingButton } from '../components/WaitingButton';
import { WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { knowledge } from '../lib/knowledge';
import { useTyping } from '../lib/typing';
import {
  busy,
  canHint,
  connection,
  draft,
  goToStart,
  guessDraft,
  mode,
  myTurn,
  names,
  notice,
  practicing,
  revealAsk,
  setMode,
  submitMode,
  view,
} from '../store';

type Hint = Extract<Turn, { kind: 'hint' }>;

/**
 * An invited friend's first turn, one word at a time like the solo round:
 * first their own, with the hint that came with the invite, then their
 * partner's, if they'd rather give a hint. It's a real move in the real game.
 * Once it's played, the turn screen takes over with both words on it.
 */
export function FirstTurn() {
  useTyping();
  const v = view.value;
  const me = v?.seat ?? 2;
  const clues = (v?.turns ?? []).filter((t): t is Hint => t.kind === 'hint' && t.seat !== me);
  // A first guess that's right stays up for a moment, to be enjoyed.
  const solved = v?.solved[me] ?? false;
  const guessing = solved || mode.value === 'guess';
  // Each step opens on its own heading, as a new screen would.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [guessing]);
  // Hints are set down the first time they're shown, not again on the way back.
  const [seen, setSeen] = useState(0);
  if (!v) return null;

  const them = partnerOf(me);
  const partner = names.value[them];
  const waiting = !myTurn.value;
  const facts = knowledge(v.lengths[me], clues);

  return (
    <main class="screen turn solo">
      <BackButton
        onClick={() => {
          if (guessing || clues.length === 0) goToStart();
          else setMode('guess');
        }}
      />
      {guessing ? (
        <>
          <h1 ref={headingRef} tabIndex={-1} class="screen-title">
            {solved ? 'You got it!' : 'Can you get your word?'}
          </h1>
          <p class="muted">
            {solved
              ? `Now it’s ${partner}’s turn.`
              : `Teal is the right spot. Orange is in the word. Guess it, or give ${partner} a hint instead.`}
          </p>
          <MyWord clues={clues} seen={seen} />
        </>
      ) : (
        <>
          <h1 ref={headingRef} tabIndex={-1} class="screen-title">
            {clues.length > 0
              ? `Give ${partner} a hint`
              : waiting
                ? `${partner} goes first`
                : 'You go first'}
          </h1>
          <p class="muted">
            You can see {partner}’s word, and {partner} can’t.{' '}
            {waiting ? 'Spell a hint while you wait.' : 'Spell something that helps.'}
          </p>
          <TheirWord />
        </>
      )}

      <div class="controls">
        {revealAsk.value === them && <GiveUp />}
        {notice.value ? (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        ) : (
          connection.value !== 'open' && (
            <p class="notice notice--quiet" role="status">
              Connecting…
            </p>
          )
        )}
        <Keyboard hinting={!guessing} hand={v.hand} letters={facts.letters} />
        <div class="controls-actions">
          {!guessing && <ShuffleButton />}
          {waiting && !practicing.value && <NotifyBell partner={partner} />}
          {guessing && !waiting && canHint() && (
            <button
              type="button"
              class="button button--quiet"
              onClick={() => {
                setSeen(clues.length);
                setMode('hint');
              }}
            >
              Give a hint
            </button>
          )}
          {waiting ? (
            <WaitingButton partner={partner} />
          ) : (
            <button
              type="button"
              class="button button--primary controls-go"
              disabled={busy.value}
              onClick={submitMode}
            >
              {guessing
                ? 'Guess'
                : draft.value.length > 0
                  ? `Play ${upper(draftWord(draft.value))}`
                  : 'Play hint'}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

/** Your word: the hints so far, and slots for a guess. `seen` of the hints were on screen before. */
function MyWord({ clues, seen }: { clues: readonly Hint[]; seen: number }) {
  const v = view.value;
  if (!v) return null;
  const me = v.seat;
  const them = partnerOf(me);
  const length = v.lengths[me];
  const facts = knowledge(length, clues);
  const word = guessDraft.value;
  return (
    <WordPanel
      key="mine"
      id="mine"
      title="Your word"
      owner={me}
      giver={them}
      size="big"
      length={length}
      facts={facts}
      solved={v.solved[me] ? (v.words[me] ?? undefined) : undefined}
      clues={clues}
      fresh={clues.length - seen}
      before={knowledge(length, clues.slice(0, seen))}
      cluesLabel={`Hints from ${names.value[them]}`}
      input={{
        word,
        colors: Array.from(word, (letter, i) =>
          facts.known[i] === letter ? ('green' as const) : undefined,
        ),
        slots: length,
        active: true,
        label: word
          ? `Guess your word: ${upper(word)}, ${word.length} of ${length} letters`
          : `Guess your word, ${length} letters`,
        onActivate: () => {
          setMode('guess');
        },
      }}
    />
  );
}

/** Your partner's word, which only you can see, and the rack to spell a hint on. */
function TheirWord() {
  const v = view.value;
  if (!v) return null;
  const them = partnerOf(v.seat);
  const partner = names.value[them];
  const theirs = v.words[them] ?? '';
  const hint = draftWord(draft.value);
  const colors = colorWord(hint, theirs);
  return (
    <WordPanel
      key="theirs"
      id="theirs"
      title={`${partner}’s word`}
      owner={them}
      giver={v.seat}
      size="small"
      length={theirs.length}
      facts={knowledge(theirs.length, [])}
      intro={`${partner}’s word is ${upper(theirs)}. ${partner} knows:`}
      ghost={theirs}
      solved={v.solved[them] ? theirs : undefined}
      clues={[]}
      cluesLabel={`Hints you gave ${partner}`}
      input={{
        word: hint,
        colors,
        slots: v.hand.length,
        open: true,
        active: true,
        label: hint ? `Hint for ${partner}: ${describeRow(hint, colors)}` : `Hint for ${partner}`,
        onActivate: () => {
          setMode('hint');
        },
      }}
    />
  );
}
