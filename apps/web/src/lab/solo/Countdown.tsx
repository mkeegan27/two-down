import { colorWord } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { GoButton } from '../../components/GoButton';
import { GuessKeys } from '../../components/Keys';
import { TileRow } from '../../components/TileRow';
import { WordPanel } from '../../components/WordPanel';
import { describeRow, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { knowledge } from '../../lib/knowledge';
import { noteBoard, straighten, wave } from '../../lib/motion';
import { useTyping } from '../../lib/typing';
import { announce, busy, guessDraft, notice } from '../../store';
import { go, goHome, over } from '../path';
import { clearTyping, isRealWord, refuse, useLanding, useLetters } from '../table';
import { Count, possible } from './Count';
import { aim, LIBRARY, openedFromWords } from './Library';
import { played } from './played';
import {
  bestHints,
  countdown,
  LONGEST_HINT,
  possibleWords,
  SHORTEST_HINT,
  targetAddress,
  type Step,
  type Target,
} from './rules';
import {
  beats,
  bestOf,
  cleared,
  keepScore,
  letters,
  noteNext,
  scores,
  scoreText,
  shortestKnown,
  upNext,
} from './scores';
import { Steps } from './Steps';
import { countPlay, sendBest } from './sync';

/** The hints that cleared a word best, before now. */
function bestSoFar(id: string): readonly string[] | null {
  const word = cleared(id);
  return word ? bestOf(word) : null;
}

/** Back to your words, if the word was opened there or is one of them, or to the start. */
function leave(before: readonly string[] | null): void {
  if (before || openedFromWords()) go(LIBRARY);
  else goHome();
}

/** Hints before "Show me" is offered. */
const STUCK_AFTER = 4;
/** The last hint lands and the count falls to one. Then the word turns teal and waves, and it's over. */
const WON_AFTER_MS = 750;
const OVER_AFTER_MS = 1900;

/** Give hints for a word you can see, until it's the only one they fit. */
export function Countdown({ target }: { target: Target }) {
  const [hints, setHints] = useState<readonly string[]>([]);
  const steps = countdown(target.word, hints);
  // Their best as this try began.
  const [before, setBefore] = useState<readonly string[] | null>(() => bestSoFar(target.id));
  useEffect(() => {
    noteNext(target);
  }, [target]);

  if (over.value)
    return (
      <Result
        target={target}
        steps={steps}
        before={before}
        onAgain={() => {
          setHints([]);
          setBefore(bestSoFar(target.id));
          over.value = false;
        }}
      />
    );
  return (
    <Round
      target={target}
      steps={steps}
      toBeat={before}
      onHint={(hint) => {
        const all = [...hints, hint];
        setHints(all);
        countPlay();
        // Kept at once, so leaving before the end doesn't lose it.
        if (countdown(target.word, all).at(-1)?.left.length === 1) {
          keepScore(target, all, played.value ?? []);
          void sendBest(target.id);
        }
      }}
      onEnd={() => {
        over.value = true;
      }}
    />
  );
}

function Round({
  target: { word, offLimits },
  steps,
  toBeat,
  onHint,
  onEnd,
}: {
  target: Target;
  steps: readonly Step[];
  /** Their best so far, if they've cleared it before. */
  toBeat: readonly string[] | null;
  onHint: (hint: string) => void;
  onEnd: () => void;
}) {
  useLetters(LONGEST_HINT);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const left = steps.at(-1)?.left ?? possibleWords(word.length);
  const typed = guessDraft.value;
  const colors = colorWord(typed, word);
  const clues = steps.map(({ hint, colors }) => ({ word: hint, colors }));
  const facts = knowledge(word.length, clues);
  const before = knowledge(word.length, clues.slice(0, -1));
  const news = [...facts.letters].filter(([l, s]) => before.letters.get(l) !== s).map(([l]) => l);
  const done = left.length === 1;
  const [won, setWon] = useState(false);
  useLanding('.hint-step .step-tiles');

  useEffect(() => {
    if (!done) return;
    // The keys rest while it plays out. Leaving early calls it off.
    busy.value = true;
    const teal = setTimeout(() => {
      setWon(true);
    }, WON_AFTER_MS);
    const end = setTimeout(onEnd, OVER_AFTER_MS);
    return () => {
      clearTimeout(teal);
      clearTimeout(end);
      busy.value = false;
    };
    // Once, as the last hint is played.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  useLayoutEffect(() => {
    if (won) void wave(document.querySelector('.word-panel .word-row .word-cells'));
  }, [won]);

  async function play() {
    if (busy.value || done) return;
    const hint = guessDraft.value;
    if (hint.length < SHORTEST_HINT) {
      refuse(`A hint needs at least ${SHORTEST_HINT} letters.`);
      return;
    }
    if (steps.some((s) => s.hint === hint)) {
      refuse(`You already played ${upper(hint)}.`);
      return;
    }
    if (hint.includes(word)) {
      refuse(`A hint can’t have ${upper(word)} in it.`);
      return;
    }
    if (offLimits && hint.includes(offLimits)) {
      refuse(`${upper(offLimits)} is off limits for this one.`);
      return;
    }
    busy.value = true;
    if (await isRealWord(hint)) {
      await straighten();
      const now = countdown(word, [...steps.map((s) => s.hint), hint]).at(-1)?.left.length ?? 0;
      announce(`${upper(hint)}. ${possible(now)}.`);
      noteBoard(true);
      clearTyping();
      onHint(hint);
      if (now === 1) return;
    }
    busy.value = false;
  }
  useTyping(() => void play());

  return (
    <main class="screen turn solo">
      <BackButton
        onClick={() => {
          leave(toBeat);
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title count-title">
        <Count value={left.length} />
      </h1>
      <p class="muted">
        {steps.length > 0
          ? inTheWay(left, word)
          : toBeat
            ? `To beat: ${scoreText(toBeat)}.`
            : `Give hints until only ${upper(word)} fits.${scores.value.words.length === 0 ? ' Each one rules out words its colors don’t match.' : ''}`}
      </p>
      {offLimits && (
        <p class="off-limits">
          Off limits: <s>{upper(offLimits)}</s>
        </p>
      )}
      <WordPanel
        id="countdown"
        title="The word"
        owner={1}
        giver={2}
        size="small"
        length={word.length}
        facts={won ? { ...facts, known: Array.from(word) } : facts}
        intro={`The word is ${upper(word)}. Your hints show:`}
        ghost={word}
        clues={clues}
        cluesLabel="Your hints"
        cluesBelow
        // The last hint's letters stay put, as the whole word is about to light up.
        fresh={steps.length > 0 && !done ? 1 : 0}
        before={before}
        onHome
        input={{
          word: typed,
          colors,
          slots: LONGEST_HINT,
          open: true,
          active: true,
          label: typed
            ? `Your hint: ${describeRow(typed, colors)}`
            : `Your hint, ${SHORTEST_HINT} letters or more`,
          onActivate: () => undefined,
        }}
      />
      {steps.length > 0 && <Steps steps={steps} />}

      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <GuessKeys letters={facts.letters} fresh={new Set(news)} />
        <div class="controls-actions">
          {steps.length >= STUCK_AFTER && left.length > 1 && (
            <button
              type="button"
              class="button button--quiet"
              onClick={() => {
                clearTyping();
                onEnd();
              }}
            >
              Show me
            </button>
          )}
          <GoButton
            class="button button--primary controls-go"
            doing="Checking"
            only={!done}
            onClick={() => void play()}
          >
            {typed ? `Play ${upper(typed)}` : 'Play hint'}
          </GoButton>
        </div>
      </div>
    </main>
  );
}

/** Names the words still to rule out: all of them near the end, or a few. */
function inTheWay(left: readonly string[], word: string): string {
  const others = left.filter((w) => w !== word).map(upper);
  if (others.length === 0) return `Only ${upper(word)} is left.`;
  if (others.length <= 4) return `Still to rule out: ${others.join(', ')}`;
  return `Like ${others.slice(0, 3).join(', ')}…`;
}

function Result({
  target,
  steps,
  before,
  onAgain,
}: {
  target: Target;
  steps: readonly Step[];
  /** Their best before this, if they'd cleared it. */
  before: readonly string[] | null;
  onAgain: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { word } = target;
  const done = steps.at(-1)?.left.length === 1;
  const hints = steps.map((s) => s.hint);
  // Only for a word they gave up on: anything more would spoil another go.
  const example = useMemo(() => (done ? undefined : bestHints(target, 1)[0]), [target, done]);
  const next = upNext(target.id, played.value ?? []);
  const improved = done && before !== null && beats(hints, before);
  const better = done ? aim(target.id, improved || !before ? hints : before) : null;

  return (
    <main class="home first">
      <BackButton
        onClick={() => {
          leave(before);
        }}
      />
      <div class="first-intro solo-done">
        <TileRow word={word} label="The word" travels="mine" />
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {!done
            ? example
              ? 'One hint would do it'
              : 'This is a tough one'
            : improved
              ? 'New best!'
              : steps.length === 1
                ? 'Down to one, in one hint!'
                : `Down to one in ${steps.length} hints`}
        </h1>
        <Steps steps={steps} />
        {example && <p class="muted">For example, {upper(example)}.</p>}
        {done && (
          <p>
            {scoreText(hints)}.{' '}
            {improved
              ? `It was ${hints.length === before.length ? letters(before) : scoreText(before)}.`
              : before && beats(before, hints) && `Your best is still ${scoreText(before)}.`}
          </p>
        )}
        {done && shortestKnown(target, hints) ? (
          <p class="solo-star">★ That’s the shortest hint we know of.</p>
        ) : (
          better && <p class="muted">{better}</p>
        )}
      </div>
      <div class="first-actions">
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => {
            go(next ? targetAddress(next.id) : LIBRARY);
          }}
        >
          {next ? 'Next word' : 'Your words'}
        </button>
        <div class="first-more">
          <button type="button" class="button button--text" onClick={onAgain}>
            {better ? 'Beat your best' : 'Try this one again'}
          </button>
          {next && scores.value.words.length > 0 && (
            <button
              type="button"
              class="button button--text"
              onClick={() => {
                go(LIBRARY);
              }}
            >
              Your words
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
