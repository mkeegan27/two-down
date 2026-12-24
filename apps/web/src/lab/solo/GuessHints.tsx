import { useState } from 'preact/hooks';
import { GuessKeys } from '../../components/Keys';
import { TileRow } from '../../components/TileRow';
import { WordPanel } from '../../components/WordPanel';
import { describeError, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { knowledge } from '../../lib/knowledge';
import { straighten, wave } from '../../lib/motion';
import { useTyping } from '../../lib/typing';
import { announce, busy, guessDraft, notice } from '../../store';
import { go } from '../path';
import { clearTyping, isRealWord, refuse, useLetters } from '../table';
import { countdown, targetAddress, TARGETS, type Target } from './rules';

/** A friend's hints, and the word to guess from them. */
export function GuessHints({ target, hints }: { target: Target; hints: readonly string[] }) {
  const length = target.word.length;
  useLetters(length);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [misses, setMisses] = useState<readonly string[]>([]);
  const [end, setEnd] = useState<'solved' | 'shown' | null>(null);
  const steps = countdown(target.word, hints);
  const clues = steps.map(({ hint, colors }) => ({ word: hint, colors }));
  const left = steps.at(-1)?.left.length ?? 0;
  const facts = knowledge(length, clues);
  const typed = guessDraft.value;

  async function guess() {
    if (busy.value) return;
    const word = guessDraft.value;
    const about = { partner: 'your friend', length };
    if (word.length !== length) {
      refuse(describeError('wrong-length', undefined, about));
      return;
    }
    if (misses.includes(word)) {
      refuse(describeError('already-guessed', word, about));
      return;
    }
    busy.value = true;
    const right = word === target.word;
    // Asking about the right word would hint at it.
    if (right || (await isRealWord(word))) {
      await straighten(right);
      if (right) {
        await wave();
        setEnd('solved');
      } else {
        setMisses([...misses, word]);
        announce(`${upper(word)} isn’t it.`);
      }
      clearTyping();
    }
    busy.value = false;
  }
  useTyping(() => {
    if (!end) void guess();
  });

  if (end) return <Answer target={target} solved={end === 'solved'} guesses={misses.length + 1} />;
  return (
    <main class="screen turn solo">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {hints.length === 1 ? 'One hint' : `${hints.length} hints`}. What’s the word?
      </h1>
      <p class="muted">
        From a friend. Teal is the right spot, orange is in the word.
        {left === 1 && ' Only one everyday word fits.'}
      </p>
      <WordPanel
        id="guess"
        title="The word"
        owner={2}
        giver={1}
        size="big"
        length={length}
        facts={facts}
        clues={clues}
        cluesLabel="Your friend’s hints"
        misses={misses}
        input={{
          word: typed,
          colors: Array.from(typed, (letter, i) =>
            facts.known[i] === letter ? ('green' as const) : undefined,
          ),
          slots: length,
          active: true,
          label: typed
            ? `Guess the word: ${upper(typed)}, ${typed.length} of ${length} letters`
            : `Guess the word, ${length} letters`,
          onActivate: () => undefined,
        }}
      />
      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <GuessKeys letters={facts.letters} />
        <div class="controls-actions">
          {misses.length > 0 && (
            <button
              type="button"
              class="button button--quiet"
              onClick={() => {
                clearTyping();
                setEnd('shown');
              }}
            >
              Show me
            </button>
          )}
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={() => void guess()}
          >
            Guess
          </button>
        </div>
      </div>
    </main>
  );
}

function Answer({ target, solved, guesses }: { target: Target; solved: boolean; guesses: number }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  // Not the word they've just seen.
  const next = TARGETS[target.number] ?? target;
  return (
    <main class="home first">
      <div class="first-intro solo-done">
        <TileRow word={target.word} label="The word" />
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {solved ? 'You got it' : 'That was the word'}
        </h1>
        <p class="first-lede muted">
          {solved && `In ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}. `}
          Now give hints of your own to send back.
        </p>
      </div>
      <div class="first-actions">
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => {
            go(targetAddress(next.number));
          }}
        >
          Give some hints
        </button>
      </div>
    </main>
  );
}
