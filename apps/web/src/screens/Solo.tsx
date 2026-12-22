import { colorWord, type Turn } from '@two-down/game';
import { useEffect, useRef } from 'preact/hooks';
import { Keyboard, ShuffleButton } from '../components/Keys';
import { WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { soloStep } from '../lib/solo';
import { useTyping } from '../lib/typing';
import {
  busy,
  draft,
  goToStart,
  guessDraft,
  notice,
  playTogether,
  setMode,
  showWord,
  submitMode,
  view,
} from '../store';
import { STATE_OF, Tile } from '../Tile';

type Hint = Extract<Turn, { kind: 'hint' }>;

/**
 * The solo round, one thing at a time: guess your word from two hints, spell
 * a hint for your partner's, then find a real partner. Same tiles, keys and
 * rules as a turn in the game.
 */
export function SoloScreen() {
  const v = view.value;
  if (!v) return null;
  return soloStep(v) === 'done' ? <Done /> : <Round />;
}

function Round() {
  useTyping();
  const v = view.value;
  const hinting = v !== null && soloStep(v) === 'hint';
  // Each step opens on its own heading, as a new screen would.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo(0, 0);
  }, [hinting]);
  if (!v) return null;

  const theirs = v.words[1] ?? '';
  const mineLength = v.lengths[2];
  const clues = v.turns.filter((t): t is Hint => t.kind === 'hint');
  const guesses = v.turns.filter((t) => t.kind === 'guess');
  const misses = guesses.filter((t) => !t.correct).map((t) => t.guess);
  const facts = knowledge(mineLength, clues);
  // The hints are set down as the round opens, not again after a miss.
  const fresh = guesses.length === 0 ? clues.length : 0;
  const guessing = guessDraft.value;
  const guessColors = Array.from(guessing, (letter, i) =>
    facts.known[i] === letter ? ('green' as const) : undefined,
  );
  const hint = draftWord(draft.value);
  const hintColors = colorWord(hint, theirs);

  return (
    <main class="screen turn solo">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      {hinting ? (
        <>
          <Row word={v.words[2] ?? ''} label="Your word" />
          <h1 ref={headingRef} tabIndex={-1} class="screen-title">
            {guesses.at(-1)?.correct ? 'Got it. Now you give the hint' : 'Now you give the hint'}
          </h1>
          <p class="muted">You can see their word, and they can’t. Spell something that helps.</p>
          <WordPanel
            key="theirs"
            id="theirs"
            title="Their word"
            owner={1}
            giver={2}
            size="small"
            length={theirs.length}
            facts={knowledge(theirs.length, [])}
            intro={`Their word is ${upper(theirs)}. They know:`}
            ghost={theirs}
            clues={[]}
            cluesLabel="Your hints"
            input={{
              word: hint,
              colors: hintColors,
              slots: v.hand.length,
              open: true,
              active: true,
              label: hint ? `Your hint: ${describeRow(hint, hintColors)}` : 'Your hint',
              onActivate: () => {
                setMode('hint');
              },
            }}
          />
        </>
      ) : (
        <>
          <h1 ref={headingRef} tabIndex={-1} class="screen-title">
            Two hints are in
          </h1>
          <p class="muted">Teal is the right spot. Orange is in the word. What’s your word?</p>
          <WordPanel
            key="mine"
            id="mine"
            title="Your word"
            owner={2}
            giver={1}
            size="big"
            length={mineLength}
            facts={facts}
            clues={clues}
            fresh={fresh}
            before={knowledge(mineLength, [])}
            cluesLabel="Hints from your partner"
            misses={misses}
            note={misses.length > 0 ? 'Not quite! Hints light up, guesses don’t.' : undefined}
            input={{
              word: guessing,
              colors: guessColors,
              slots: mineLength,
              active: true,
              label: guessing
                ? `Guess your word: ${upper(guessing)}, ${guessing.length} of ${mineLength} letters`
                : `Guess your word, ${mineLength} letters`,
              onActivate: () => {
                setMode('guess');
              },
            }}
          />
        </>
      )}

      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <Keyboard hinting={hinting} hand={v.hand} letters={facts.letters} />
        <div class="controls-actions">
          {hinting && <ShuffleButton />}
          {!hinting && misses.length > 0 && (
            <button type="button" class="button button--quiet" onClick={showWord}>
              Show me
            </button>
          )}
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={submitMode}
          >
            {!hinting ? 'Guess' : hint ? `Play ${upper(hint)}` : 'Play hint'}
          </button>
        </div>
      </div>
    </main>
  );
}

/** The hint you gave, what it told them, and the way to a real partner. */
function Done() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const hint = view.value?.turns.findLast((t): t is Hint => t.kind === 'hint');
  if (!hint) return null;
  return (
    <main class="home first">
      <div class="first-intro solo-done">
        <Row word={hint.word} colors={hint.colors} label="Your hint" />
        <p class="muted small">{told(hint)}</p>
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          That’s the game. Now play it for real
        </h1>
        <p class="first-lede muted">There’s a new pair of words every day, one for each of you.</p>
      </div>
      <div class="first-actions">
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <button
          type="button"
          class="button button--primary button--big"
          disabled={busy.value}
          onClick={() => void playTogether()}
        >
          Start a game with a friend
        </button>
        <button type="button" class="button button--text" onClick={goToStart}>
          Back to the start
        </button>
      </div>
    </main>
  );
}

/** "You showed them 5 letters, 2 in the right spot." */
function told({ colors }: Hint): string {
  const right = colors.filter((c) => c === 'green').length;
  const found = colors.filter((c) => c !== 'grey').length;
  if (found === 0) return 'None of those are in their word, which helps too.';
  return `You showed them ${found} ${found === 1 ? 'letter' : 'letters'}, ${right || 'none'} in the right spot.`;
}

/** A finished word in tiles, all teal unless it has colors of its own. */
function Row({ word, colors, label }: { word: string; colors?: Hint['colors']; label: string }) {
  return (
    <p class="solo-row">
      <span class="visually-hidden">
        {label}: {colors ? describeRow(word, colors) : `${upper(word)}.`}
      </span>
      {Array.from(word, (letter, i) => (
        <Tile key={i} letter={letter} state={STATE_OF[colors?.[i] ?? 'green']} />
      ))}
    </p>
  );
}
