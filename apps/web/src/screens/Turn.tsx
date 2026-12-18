import { canPass, colorWord, partnerOf, secretFor, type Turn } from '@two-down/game';
import { useLayoutEffect } from 'preact/hooks';
import { GuessKeys, Hand } from '../components/Keys';
import { TopBar } from '../components/TopBar';
import { WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import {
  backspace,
  busy,
  canGuess,
  canHint,
  draft,
  game,
  guessDraft,
  mode,
  names,
  notice,
  pass,
  seat,
  setMode,
  submitMode,
  typeLetter,
} from '../store';

type Hint = Extract<Turn, { kind: 'hint' }>;
type Guess = Extract<Turn, { kind: 'guess' }>;

/**
 * One player's turn, split in two. On top, bigger, is their own word: what
 * the hints so far say about it, the hints themselves, and slots to type a
 * guess. Below is their partner's word, with slots to spell a hint. Tapping
 * either row of slots points the keyboard at it.
 */
export function TurnScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useTyping();
  const g = game.value;
  if (!g) return null;

  const n = names.value;
  const me = seat.value;
  const them = partnerOf(me);
  const mine = secretFor(g.puzzle, me).word;
  const theirs = secretFor(g.puzzle, them).word;
  const hintsBy = (s: typeof me) =>
    g.turns.filter((t): t is Hint => t.kind === 'hint' && t.seat === s);
  const forMe = hintsBy(them);
  const forThem = hintsBy(me);
  const misses = g.turns
    .filter((t): t is Guess => t.kind === 'guess' && t.seat === me && !t.correct)
    .map((t) => t.guess);

  const hinting = mode.value === 'hint';
  const hint = draftWord(draft.value);
  const hintColors = colorWord(hint, theirs);
  const guessing = guessDraft.value;
  const both = canHint() && canGuess();
  const mineFacts = knowledge(mine.length, forMe);
  // A guess only echoes what the hints proved: a letter in a pinned spot shows
  // green. Anything more would give the word away.
  const guessColors = Array.from(guessing, (letter, i) =>
    mineFacts.known[i] === letter ? ('green' as const) : undefined,
  );
  const pinned = Array.from(guessing).filter((letter, i) => mineFacts.known[i] === letter);

  return (
    <main class="screen turn">
      <TopBar game={g}>
        <h1 ref={headingRef} tabIndex={-1} class={`turn-title seat-mark seat-mark--${me}`}>
          {n[me]}’s turn
        </h1>
      </TopBar>

      <WordPanel
        id="mine"
        title="Your word"
        owner={me}
        giver={them}
        size="big"
        length={mine.length}
        facts={mineFacts}
        solved={g.solved[me] ? mine : undefined}
        clues={forMe}
        cluesLabel={`Hints from ${n[them]}`}
        misses={misses}
        input={{
          word: guessing,
          colors: guessColors,
          slots: mine.length,
          active: !hinting,
          label: guessing
            ? `Guess your word: ${upper(guessing)}, ${guessing.length} of ${mine.length} letters${
                pinned.length > 0
                  ? `. ${pinned.map(upper).join(', ')} where the hints put them`
                  : ''
              }`
            : `Guess your word, ${mine.length} letters`,
          onActivate: () => {
            setMode('guess');
          },
        }}
      />

      <WordPanel
        id="theirs"
        title={`${n[them]}’s word`}
        owner={them}
        giver={me}
        size="small"
        length={theirs.length}
        facts={knowledge(theirs.length, forThem)}
        intro={`${n[them]}’s word is ${upper(theirs)}. ${n[them]} knows:`}
        ghost={theirs}
        solved={g.solved[them] ? theirs : undefined}
        clues={forThem}
        cluesLabel={`Hints you gave ${n[them]}`}
        input={{
          word: hint,
          colors: hintColors,
          slots: Math.min(Math.max(theirs.length, hint.length + 1), g.hands[me].length),
          active: hinting,
          label: hint
            ? `Hint for ${n[them]}: ${describeRow(hint, hintColors)}`
            : `Hint for ${n[them]}`,
          onActivate: () => {
            setMode('hint');
          },
        }}
      />

      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        {both && (
          <div class="mode-toggle" role="group" aria-label="Keyboard">
            <button
              type="button"
              aria-pressed={!hinting}
              onClick={() => {
                setMode('guess');
              }}
            >
              Guess yours
            </button>
            <button
              type="button"
              aria-pressed={hinting}
              onClick={() => {
                setMode('hint');
              }}
            >
              Hint for {n[them]}
            </button>
          </div>
        )}
        {hinting ? <Hand hand={g.hands[me]} /> : <GuessKeys letters={mineFacts.letters} />}
        <div class="controls-actions">
          {canPass(g, me) && (
            <button
              type="button"
              class="button button--quiet"
              disabled={busy.value}
              onClick={() => void pass()}
            >
              Pass
            </button>
          )}
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={submitMode}
          >
            {hinting ? (hint ? `Play ${upper(hint)}` : 'Play hint') : 'Guess'}
          </button>
        </div>
      </div>
    </main>
  );
}

/**
 * On a keyboard, typing goes to whichever word the keys point at: letters
 * add, Backspace takes the last back, Enter plays it.
 */
function useTyping() {
  // Listen before the screen paints, so no keystroke lands between the two.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select')) return;
      // Enter on a button presses it, except on a row of slots, where it plays the word.
      const onControl = target?.closest('button:not(.word-input), a') != null;
      if (/^[a-z]$/i.test(event.key)) typeLetter(event.key);
      else if (event.key === 'Backspace') backspace();
      else if (event.key === 'Enter' && !onControl) submitMode();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
