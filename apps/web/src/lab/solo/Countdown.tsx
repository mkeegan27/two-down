import { colorWord } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { useState } from 'preact/hooks';
import { GuessKeys } from '../../components/Keys';
import { TileRow } from '../../components/TileRow';
import { WordPanel } from '../../components/WordPanel';
import { describeRow, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { knowledge } from '../../lib/knowledge';
import { straighten } from '../../lib/motion';
import { useTyping } from '../../lib/typing';
import { announce, busy, guessDraft, notice } from '../../store';
import { go } from '../path';
import { clearTyping, isRealWord, refuse, useLetters } from '../table';
import { Count, number } from './Count';
import {
  countdown,
  hintsAddress,
  isDone,
  LONGEST_HINT,
  POSSIBLE,
  SHORTEST_HINT,
  targetAddress,
  TARGETS,
  type Target,
} from './rules';
import { Steps } from './Steps';

/** Hints before "Show me" is offered. */
const STUCK_AFTER = 4;
/** Few enough words left to name the ones in the way. */
const NEARLY = 4;
/** A moment to watch the last count reach one. */
const LAST_BEAT_MS = 1100;

/** Give hints for two words you can see, until they're the only ones the hints fit. */
export function Countdown({ target }: { target: Target }) {
  const [hints, setHints] = useState<readonly string[]>([]);
  const [ended, setEnded] = useState(false);

  if (ended)
    return (
      <Result
        target={target}
        hints={hints}
        onAgain={() => {
          setHints([]);
          setEnded(false);
        }}
      />
    );
  return (
    <Round
      target={target}
      hints={hints}
      onHint={(hint) => {
        setHints([...hints, hint]);
      }}
      onEnd={() => {
        setEnded(true);
      }}
    />
  );
}

function Round({
  target: { words },
  hints,
  onHint,
  onEnd,
}: {
  target: Target;
  hints: readonly string[];
  onHint: (hint: string) => void;
  onEnd: () => void;
}) {
  useLetters(LONGEST_HINT);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const typed = guessDraft.value;
  const done = words.every((word) => isDone(countdown(word, hints)));

  async function play() {
    if (busy.value || done) return;
    const hint = guessDraft.value;
    if (hint.length < SHORTEST_HINT) {
      refuse(`A hint needs at least ${SHORTEST_HINT} letters.`);
      return;
    }
    if (hints.includes(hint)) {
      refuse(`You already played ${upper(hint)}.`);
      return;
    }
    const inside = words.find((word) => hint.includes(word));
    if (inside) {
      refuse(`A hint can’t have ${upper(inside)} in it.`);
      return;
    }
    busy.value = true;
    if (await isRealWord(hint)) {
      await straighten();
      clearTyping();
      const now = words.map((word) => countdown(word, [...hints, hint]));
      announce(
        `${upper(hint)}. ${words.map((word, i) => `${upper(word)}: ${possible(now[i]?.at(-1)?.left.length ?? 0)}`).join('. ')}.`,
      );
      onHint(hint);
      // The keys rest while the last count falls.
      if (now.every(isDone)) {
        setTimeout(() => {
          busy.value = false;
          onEnd();
        }, LAST_BEAT_MS);
        return;
      }
    }
    busy.value = false;
  }
  useTyping(() => void play());

  return (
    <main class="screen turn solo">
      <div class="solo-head">
        <BackButton
          onClick={() => {
            go('/lab');
          }}
        />
        <h1 ref={headingRef} tabIndex={-1} class="screen-title count-title">
          Get both words down to one
        </h1>
      </div>
      {hints.length === 0 && <p class="muted">Every hint counts for both words.</p>}
      {words.map((word, i) => (
        <Word key={word} id={`word-${i}`} word={word} hints={hints} typed={typed} />
      ))}

      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <GuessKeys letters={NO_COLORS} />
        <div class="controls-actions">
          {hints.length >= STUCK_AFTER && !done && (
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
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={() => void play()}
          >
            {typed ? `Play ${upper(typed)}` : 'Play hint'}
          </button>
        </div>
      </div>
    </main>
  );
}

/** A letter can be right for one word and wrong for the other, so the keys stay plain. */
const NO_COLORS = new Map<string, never>();

/** One of the two words: how many are possible, and the hint being typed as it colors it. */
function Word({
  id,
  word,
  hints,
  typed,
}: {
  id: string;
  word: string;
  hints: readonly string[];
  typed: string;
}) {
  const all = countdown(word, hints);
  // Once it's the only one left, later hints are for the other word.
  const end = all.findIndex((s) => s.left.length === 1);
  const steps = end < 0 ? all : all.slice(0, end + 1);
  const done = end >= 0;
  const left = steps.at(-1)?.left ?? POSSIBLE;
  const colors = colorWord(typed, word);
  const facts = knowledge(
    word.length,
    steps.map(({ hint, colors }) => ({ word: hint, colors })),
  );
  return (
    <section class="solo-word" aria-label={upper(word)}>
      <WordPanel
        id={id}
        title={
          <>
            <Count value={left.length} /> possible
          </>
        }
        owner={1}
        giver={2}
        size="small"
        length={word.length}
        // The steps below show every letter, so there's no need for chips too.
        facts={{ ...facts, elsewhere: [], absent: [] }}
        intro={`The word is ${upper(word)}. In the right spot so far:`}
        ghost={word}
        solved={done ? word : undefined}
        clues={[]}
        cluesLabel="Your hints"
        input={{
          word: typed,
          colors,
          slots: LONGEST_HINT,
          open: true,
          active: true,
          label: typed
            ? `Your hint, for ${upper(word)}: ${describeRow(typed, colors)}`
            : `Your hint, for ${upper(word)}: ${SHORTEST_HINT} letters or more`,
          onActivate: () => undefined,
        }}
      />
      {steps.length > 0 && <Steps steps={steps} word={word} />}
      {!done && left.length <= NEARLY && (
        <p class="muted small">
          Still to rule out:{' '}
          {left
            .filter((w) => w !== word)
            .map(upper)
            .join(', ')}
        </p>
      )}
    </section>
  );
}

const possible = (n: number) => `${number(n)} ${n === 1 ? 'word is' : 'words are'} possible`;

function Result({
  target,
  hints,
  onAgain,
}: {
  target: Target;
  hints: readonly string[];
  onAgain: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [copied, setCopied] = useState(false);
  const { words, best } = target;
  const done = words.every((word) => isDone(countdown(word, hints)));
  const others = best.filter((w) => w !== hints[0]).slice(0, 4);
  const next = TARGETS[target.number];

  async function send() {
    const url = location.origin + hintsAddress(target.number, hints);
    const text = `${hints.length === 1 ? 'One hint' : `${hints.length} hints`}, two words. Can you get them?`;
    try {
      if (typeof navigator.share === 'function') await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopied(true);
        announce('Copied. Paste it to a friend.');
      }
    } catch {
      // They closed the share sheet.
    }
  }

  return (
    <main class="home first">
      <div class="first-intro solo-done">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {!done
            ? 'One hint would do it'
            : hints.length === 1
              ? 'Two down, in one hint!'
              : `Two down in ${hints.length} hints`}
        </h1>
        {words.map((word) => (
          <div key={word} class="solo-word">
            <TileRow word={word} label="The word" />
            <Steps steps={countdown(word, hints)} word={word} />
          </div>
        ))}
        <p class="muted small">
          {done && hints.length === 1 ? 'Others that do it: ' : 'In one hint: '}
          {others.map(upper).join(', ')}
        </p>
      </div>
      <div class="first-actions">
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => {
            go(next ? targetAddress(next.number) : '/lab');
          }}
        >
          {next ? 'Next two words' : 'Back to the lab'}
        </button>
        {done && (
          <button type="button" class="button button--big" onClick={() => void send()}>
            {copied ? 'Copied' : 'Send your hints to a friend'}
          </button>
        )}
        <button type="button" class="button button--text" onClick={onAgain}>
          Try these again
        </button>
      </div>
    </main>
  );
}
