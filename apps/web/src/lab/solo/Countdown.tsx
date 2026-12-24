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
  LONGEST_HINT,
  POSSIBLE,
  SHORTEST_HINT,
  targetAddress,
  TARGETS,
  type Step,
  type Target,
} from './rules';
import { Steps } from './Steps';

/** Hints before "Show me" is offered. */
const STUCK_AFTER = 4;
/** A moment to watch the count reach one. */
const LAST_BEAT_MS = 1100;

/** Give hints for a word you can see, until it's the only one they fit. */
export function Countdown({ target }: { target: Target }) {
  const [hints, setHints] = useState<readonly string[]>([]);
  const [ended, setEnded] = useState(false);
  const steps = countdown(target.word, hints);

  if (ended)
    return (
      <Result
        target={target}
        steps={steps}
        onAgain={() => {
          setHints([]);
          setEnded(false);
        }}
      />
    );
  return (
    <Round
      target={target}
      steps={steps}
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
  target: { word },
  steps,
  onHint,
  onEnd,
}: {
  target: Target;
  steps: readonly Step[];
  onHint: (hint: string) => void;
  onEnd: () => void;
}) {
  useLetters(LONGEST_HINT);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [spotsAllowed, setSpotsAllowed] = useState(false);
  const left = steps.at(-1)?.left ?? POSSIBLE;
  const typed = guessDraft.value;
  const colors = colorWord(typed, word);
  const facts = knowledge(
    word.length,
    steps.map(({ hint, colors }) => ({ word: hint, colors })),
  );

  async function play() {
    if (busy.value || left.length === 1) return;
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
    const placed = Array.from(hint).filter((_, i) => colors[i] === 'green');
    if (!spotsAllowed && placed.length > 0) {
      refuse(`Not in the right spot: move ${upper([...new Set(placed)].join(', '))}.`);
      return;
    }
    busy.value = true;
    if (await isRealWord(hint)) {
      await straighten();
      clearTyping();
      const now = countdown(word, [...steps.map((s) => s.hint), hint]).at(-1)?.left.length ?? 0;
      announce(`${upper(hint)}. ${possible(now)}.`);
      onHint(hint);
      // The keys rest while the last count falls.
      if (now === 1) {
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
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title count-title">
        <Count value={left.length} /> {left.length === 1 ? 'word is' : 'words are'} possible
      </h1>
      <p class="muted">
        {steps.length === 0
          ? `Give hints for ${upper(word)} until it’s the only one left. ${spotsAllowed ? 'Letters can be in the right spot.' : 'No letter can be in the right spot.'}`
          : inTheWay(left, word)}
      </p>
      <WordPanel
        id="countdown"
        title="The word"
        owner={1}
        giver={2}
        size="small"
        length={word.length}
        facts={facts}
        intro={`The word is ${upper(word)}. Your hints show:`}
        ghost={word}
        clues={[]}
        cluesLabel="Your hints"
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
      {steps.length === 0 && (
        <button
          type="button"
          class="button button--text spots-rule"
          onClick={() => {
            setSpotsAllowed(!spotsAllowed);
            // Back to the letters, so Enter plays the hint.
            document.querySelector<HTMLElement>('.word-input')?.focus();
          }}
        >
          {spotsAllowed ? 'Don’t allow the right spot' : 'Allow the right spot'}
        </button>
      )}

      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <GuessKeys letters={facts.letters} />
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

const possible = (n: number) => `${number(n)} ${n === 1 ? 'word is' : 'words are'} possible`;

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
  onAgain,
}: {
  target: Target;
  steps: readonly Step[];
  onAgain: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [copied, setCopied] = useState(false);
  const { word, best } = target;
  const done = steps.at(-1)?.left.length === 1;
  const others = best.filter((w) => w !== steps[0]?.hint).slice(0, 4);
  const next = TARGETS[target.number];

  async function send() {
    const hints = steps.map((s) => s.hint);
    const url = location.origin + hintsAddress(target.number, hints);
    const text = `${hints.length === 1 ? 'One hint' : `${hints.length} hints`}, one word. Can you get it?`;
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
        <TileRow word={word} label="The word" />
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {!done
            ? 'One hint would do it'
            : steps.length === 1
              ? 'Down to one, in one hint!'
              : `Down to one in ${steps.length} hints`}
        </h1>
        <Steps steps={steps} />
        {others.length > 0 && (
          <p class="muted small">
            {done && steps.length === 1 ? 'Others that do it:' : 'In one hint:'}{' '}
            {others.map(upper).join(', ')}
          </p>
        )}
      </div>
      <div class="first-actions">
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => {
            go(next ? targetAddress(next.number) : '/lab');
          }}
        >
          {next ? 'Next word' : 'Back to the lab'}
        </button>
        {done && (
          <button type="button" class="button button--big" onClick={() => void send()}>
            {copied ? 'Copied' : 'Send your hints to a friend'}
          </button>
        )}
        <button type="button" class="button button--text" onClick={onAgain}>
          Try this one again
        </button>
      </div>
    </main>
  );
}
