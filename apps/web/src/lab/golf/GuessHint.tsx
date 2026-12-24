import { useState } from 'preact/hooks';
import { GuessKeys } from '../../components/Keys';
import { TileRow } from '../../components/TileRow';
import { WordPanel } from '../../components/WordPanel';
import * as api from '../../lib/api';
import { describeError, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { knowledge } from '../../lib/knowledge';
import { shake, straighten, wave } from '../../lib/motion';
import { useTyping } from '../../lib/typing';
import { announce, busy, guessDraft, notice } from '../../store';
import { go } from '../path';
import { attempt, holeAddress, isIn, nextHole, type Hole } from './rules';
import { clearTyping, useTable } from './table';

/** A friend's hint, and the word to guess from it alone. */
export function GuessHint({ hole, hint }: { hole: Hole; hint: string }) {
  useTable(hole, 'guess');
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [misses, setMisses] = useState<readonly string[]>([]);
  const [end, setEnd] = useState<'solved' | 'shown' | null>(null);
  const played = attempt(hole, hint);
  const { colors } = played;
  const clues = [{ word: hint, colors }];
  const length = hole.word.length;
  const facts = knowledge(length, clues);
  const typed = guessDraft.value;

  function refuse(why: string) {
    notice.value = why;
    announce(why);
    shake();
  }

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
    try {
      const right = word === hole.word;
      // Asking about the right word would hint at it.
      if (!right && !(await api.checkWords([word])).isWord(word)) {
        refuse(describeError('not-a-word', word, about));
        return;
      }
      await straighten(right);
      if (right) {
        await wave();
        setEnd('solved');
      } else {
        setMisses([...misses, word]);
        announce(`${upper(word)} isn’t it.`);
      }
      clearTyping();
    } catch {
      refuse(describeError('network', undefined, about));
    } finally {
      busy.value = false;
    }
  }
  useTyping(() => {
    if (!end) void guess();
  });

  if (end) return <Answer hole={hole} solved={end === 'solved'} guesses={misses.length + 1} />;
  return (
    <main class="screen turn solo">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        One hint. What’s the word?
      </h1>
      <p class="muted">
        A friend picked it for you. Teal is the right spot, orange is in the word.
        {isIn(played) && ' Only one everyday word fits.'}
      </p>
      <WordPanel
        id="golf"
        title="The word"
        owner={2}
        giver={1}
        size="big"
        length={length}
        facts={facts}
        clues={clues}
        cluesLabel="Your friend’s hint"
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

function Answer({ hole, solved, guesses }: { hole: Hole; solved: boolean; guesses: number }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  // Not the word they've just seen.
  const next = nextHole(hole) ?? hole;
  return (
    <main class="home first">
      <div class="first-intro solo-done">
        <TileRow word={hole.word} label="The word" />
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {solved ? 'You got it' : 'That was the word'}
        </h1>
        <p class="first-lede muted">
          {solved && `From one hint, in ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}. `}
          Now find a hint of your own to send back.
        </p>
      </div>
      <div class="first-actions">
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => {
            go(holeAddress(next));
          }}
        >
          Find a hint
        </button>
      </div>
    </main>
  );
}
