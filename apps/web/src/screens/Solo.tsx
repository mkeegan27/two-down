import { colorWord, type PlayerView, type Turn } from '@two-down/game';
import { GoButton } from '../components/GoButton';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Keyboard, ShuffleButton } from '../components/Keys';
import { TileRow } from '../components/TileRow';
import { useBoardMotion, WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { soloStep } from '../lib/solo';
import { useTyping } from '../lib/typing';
import {
  draft,
  friendJoined,
  goToStart,
  guessDraft,
  notice,
  partnerSpelling,
  playBot,
  playTogether,
  setMode,
  showWord,
  soloView,
  soloWatching,
  submitMode,
  team,
  view,
} from '../store';

type Hint = Extract<Turn, { kind: 'hint' }>;

/**
 * The solo round, one thing at a time: guess your word from two hints, spell
 * a hint for your partner's, watch them guess it, then find a real partner. Same tiles, keys and
 * rules as a turn in the game.
 */
export function SoloScreen() {
  // The round's own, so its last screen stays up while the next game opens.
  const v = soloView.value;
  if (!v) return null;
  return soloStep(v) === 'done' && !soloWatching.value ? <Done v={v} /> : <Round />;
}

function Round() {
  useTyping();
  const v = view.value;
  const watching = soloWatching.value;
  const hinting = v !== null && soloStep(v) !== 'guess';
  useBoardMotion(v);
  // Each step opens on its own heading, as a new screen would.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    headingRef.current?.focus();
    window.scrollTo(0, 0);
  }, [hinting, watching]);
  if (!v) return null;

  const theirs = v.words[1] ?? '';
  const mineLength = v.lengths[2];
  const hints = v.turns.filter((t): t is Hint => t.kind === 'hint');
  const clues = hints.filter((t) => t.seat !== v.seat);
  const given = hints.filter((t) => t.seat === v.seat);
  const solved = v.solved[1];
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
      <BackButton onClick={goToStart} />
      {hinting ? (
        <>
          <TileRow word={v.words[2] ?? ''} label="Your word" />
          <h1 ref={headingRef} tabIndex={-1} class="screen-title">
            {solved
              ? 'Solved!'
              : watching
                ? 'Your partner’s turn'
                : guesses.at(-1)?.correct
                  ? 'Got it. Now you give the hint'
                  : 'Now you give the hint'}
          </h1>
          <p class="muted">
            {solved
              ? 'Your hint was all they needed.'
              : watching
                ? 'They have your hint. Here comes their guess.'
                : 'You can see their word, and they can’t. Spell something that helps.'}
          </p>
          <WordPanel
            key="theirs"
            id="theirs"
            title="Their word"
            owner={1}
            giver={2}
            size="small"
            length={theirs.length}
            facts={knowledge(theirs.length, given)}
            intro={`Their word is ${upper(theirs)}. They know:`}
            ghost={theirs}
            solved={solved ? theirs : undefined}
            ending={solved}
            clues={given}
            cluesLabel="Your hints"
            coming={partnerSpelling.value?.count ?? 0}
            input={
              watching
                ? undefined
                : {
                    word: hint,
                    colors: hintColors,
                    slots: v.hand.length,
                    open: true,
                    active: true,
                    label: hint ? `Your hint: ${describeRow(hint, hintColors)}` : 'Your hint',
                    onActivate: () => {
                      setMode('hint');
                    },
                  }
            }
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

      {/* Nothing to type while they guess, so the keys leave the board to them. */}
      <div class={watching ? 'controls controls--done' : 'controls'} inert={watching}>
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
          <GoButton
            class="button button--primary controls-go"
            doing="Checking"
            only
            onClick={submitMode}
          >
            {!hinting ? 'Guess' : hint ? `Play ${upper(hint)}` : 'Play hint'}
          </GoButton>
        </div>
      </div>
    </main>
  );
}

/** The words you both solved, or else the hint you gave, and the way to a real partner. */
function Done({ v }: { v: PlayerView }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const hint = v.turns.findLast((t): t is Hint => t.kind === 'hint');
  if (!hint) return null;
  const theirs = v.words[1] ?? '';
  // Playing this while a real hint waits for a friend: back to that one, or to the game with
  // them once they've joined, which can be while this is up.
  const joined = friendJoined.value;
  const waiting = !!team.value?.hint;
  return (
    <main class="home first">
      <BackButton onClick={goToStart} />
      <div class="first-intro solo-done">
        {v.status === 'won' ? (
          // As the win leaves them: theirs above, yours below.
          <div class="solo-words">
            <TileRow word={theirs} label="Their word" travels="won" />
            <TileRow
              word={v.words[2] ?? ''}
              label="Your word"
              travels="won"
              first={theirs.length}
            />
          </div>
        ) : (
          <TileRow word={hint.word} colors={hint.colors} label="Your hint" />
        )}
        <p class="muted small">{told(hint)}</p>
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {joined
            ? `${joined} joined`
            : waiting
              ? 'That’s the game'
              : 'That’s the game. Now play it for real'}
        </h1>
        <p class="first-lede muted">
          {joined
            ? 'Your real game is ready to play.'
            : waiting
              ? 'Your real one starts when your friend opens the link.'
              : 'There’s a new pair of words every day, one for each of you.'}
        </p>
      </div>
      <div class="first-actions">
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <GoButton
          class="button button--primary button--big"
          doing={joined ? 'Opening your game' : undefined}
          onClick={() => void playTogether()}
        >
          {joined
            ? `Play with ${joined}`
            : waiting
              ? 'Back to your invite'
              : 'Start a game with a friend'}
        </GoButton>
        {/* With a friend here, the game is with them. Its space stays, so the button above does too. */}
        <GoButton
          class={`button button--quiet ${joined ? 'solo-bot--off' : ''}`}
          doing="Opening your game"
          onClick={() => void playBot()}
        >
          Play a game with a bot
        </GoButton>
      </div>
    </main>
  );
}

/** "Your COAST showed them 4 letters, 1 in the right spot." */
function told({ word, colors }: Hint): string {
  const right = colors.filter((c) => c === 'green').length;
  const found = colors.filter((c) => c !== 'grey').length;
  if (found === 0) return 'None of those are in their word, which helps too.';
  return `Your ${upper(word)} showed them ${found} ${found === 1 ? 'letter' : 'letters'}, ${right || 'none'} in the right spot.`;
}
