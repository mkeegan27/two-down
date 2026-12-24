import { colorWord } from '@two-down/game';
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
import { targetAddress, TARGETS, type Target } from './rules';

/** A friend's hints, and the two words to guess from them. */
export function GuessHints({ target, hints }: { target: Target; hints: readonly string[] }) {
  const { words } = target;
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [turn, setTurn] = useState(0);
  const [solved, setSolved] = useState<readonly string[]>([]);
  const [misses, setMisses] = useState<readonly (readonly string[])[]>(words.map(() => []));
  const [ended, setEnded] = useState(false);
  const word = words[turn] ?? '';
  useLetters(word.length);
  const typed = guessDraft.value;
  const guesses = misses.flat().length + solved.length;
  const keys = knowledge(word.length, cluesFor(word, hints)).letters;

  async function guess() {
    if (busy.value) return;
    const tried = guessDraft.value;
    const about = { partner: 'your friend', length: word.length };
    if (tried.length !== word.length) {
      refuse(describeError('wrong-length', undefined, about));
      return;
    }
    if (misses[turn]?.includes(tried)) {
      refuse(describeError('already-guessed', tried, about));
      return;
    }
    busy.value = true;
    const right = tried === word;
    // Asking about the right word would hint at it.
    if (right || (await isRealWord(tried))) {
      await straighten(right);
      if (right) {
        await wave();
        const other = words.findIndex((w) => w !== word && !solved.includes(w));
        setSolved([...solved, word]);
        if (other < 0) setEnded(true);
        else {
          announce(`${upper(word)} is right. One to go.`);
          setTurn(other);
        }
      } else {
        setMisses(misses.map((m, i) => (i === turn ? [...m, tried] : m)));
        announce(`${upper(tried)} isn’t it.`);
      }
      clearTyping();
    }
    busy.value = false;
  }
  useTyping(() => {
    if (!ended) void guess();
  });

  if (ended) return <Answer target={target} solved={solved} guesses={guesses} />;
  return (
    <main class="screen turn solo">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {hints.length === 1 ? 'One hint' : `${hints.length} hints`}, two words
      </h1>
      <p class="muted">From a friend. Guess them both.</p>
      {words.map((w, i) => {
        const clues = cluesFor(w, hints);
        const facts = knowledge(w.length, clues);
        const active = i === turn;
        const guessed = active ? typed : '';
        const name = `${i === 0 ? 'first' : 'second'} word`;
        return (
          <WordPanel
            key={w}
            id={`guess-${i}`}
            title={i === 0 ? 'First word' : 'Second word'}
            owner={2}
            giver={1}
            size="small"
            length={w.length}
            facts={facts}
            solved={solved.includes(w) ? w : undefined}
            clues={clues}
            cluesLabel="Your friend’s hints"
            misses={misses[i] ?? []}
            input={{
              word: guessed,
              colors: Array.from(guessed, (letter, n) =>
                facts.known[n] === letter ? ('green' as const) : undefined,
              ),
              slots: w.length,
              active,
              label: guessed
                ? `Guess the ${name}: ${upper(guessed)}, ${guessed.length} of ${w.length} letters`
                : `Guess the ${name}, ${w.length} letters`,
              onActivate: () => {
                if (active || busy.value) return;
                clearTyping();
                setTurn(i);
              },
            }}
          />
        );
      })}
      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <GuessKeys letters={keys} />
        <div class="controls-actions">
          {misses.flat().length > 0 && (
            <button
              type="button"
              class="button button--quiet"
              onClick={() => {
                clearTyping();
                setEnded(true);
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

/** The hints, colored for one of the words. */
const cluesFor = (word: string, hints: readonly string[]) =>
  hints.map((hint) => ({ word: hint, colors: colorWord(hint, word) }));

function Answer({
  target,
  solved,
  guesses,
}: {
  target: Target;
  solved: readonly string[];
  guesses: number;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  // Not the words they've just seen.
  const next = TARGETS[target.number] ?? target;
  const both = solved.length === target.words.length;
  return (
    <main class="home first">
      <div class="first-intro solo-done">
        {target.words.map((word) => (
          <TileRow key={word} word={word} label="The word" />
        ))}
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {both ? 'You got them both' : solved.length > 0 ? 'You got one' : 'Those were the words'}
        </h1>
        <p class="first-lede muted">
          {both && `In ${guesses} guesses. `}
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
