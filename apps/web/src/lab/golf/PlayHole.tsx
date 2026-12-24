import { colorWord } from '@two-down/game';
import { BackButton, Tile } from '@two-down/ui';
import { useState } from 'preact/hooks';
import { Hand, ShuffleButton } from '../../components/Keys';
import { TileRow } from '../../components/TileRow';
import { WordPanel } from '../../components/WordPanel';
import * as api from '../../lib/api';
import { draftWord } from '../../lib/compose';
import { describeError, describeRow, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { knowledge } from '../../lib/knowledge';
import { shake, straighten } from '../../lib/motion';
import { STATE_OF } from '../../lib/tile-state';
import { useTyping } from '../../lib/typing';
import { announce, busy, draft, notice, view } from '../../store';
import { go } from '../path';
import {
  attempt,
  bestOf,
  hintAddress,
  holeAddress,
  isIn,
  nextHole,
  scoreName,
  type Attempt,
  type Hole,
} from './rules';
import { clearTyping, useTable } from './table';

/** Tries before "Show me" is offered. */
const STUCK_AFTER = 5;

/** One word: try hints until one could only mean it, then look for a shorter one. */
export function PlayHole({ hole }: { hole: Hole }) {
  useTable(hole, 'hint');
  const [attempts, setAttempts] = useState<readonly Attempt[]>([]);
  /** Whether the result is showing, rather than the keys. */
  const [done, setDone] = useState(false);
  const best = bestOf(attempts);

  if (done)
    return (
      <Result
        hole={hole}
        best={best}
        tries={attempts.length}
        onKeepGoing={() => {
          setDone(false);
        }}
      />
    );
  return (
    <Tries
      hole={hole}
      attempts={attempts}
      onAttempt={(a) => {
        const before = bestOf(attempts);
        setAttempts([...attempts, a]);
        if (isIn(a) && (!before || a.word.length < before.word.length)) setDone(true);
      }}
      onStop={() => {
        clearTyping();
        setDone(true);
      }}
    />
  );
}

function Tries({
  hole,
  attempts,
  onAttempt,
  onStop,
}: {
  hole: Hole;
  attempts: readonly Attempt[];
  onAttempt: (a: Attempt) => void;
  onStop: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const best = bestOf(attempts);
  const hint = draftWord(draft.value);
  const colors = colorWord(hint, hole.word);

  function refuse(why: string) {
    notice.value = why;
    announce(why);
    shake();
  }

  async function play() {
    if (busy.value) return;
    const word = draftWord(draft.value);
    const about = { partner: 'your partner', length: hole.word.length };
    if (word.length < 3) {
      refuse(describeError('too-short', undefined, about));
      return;
    }
    if (word.includes(hole.word)) {
      refuse('That’s the word itself.');
      return;
    }
    if (attempts.some((a) => a.word === word)) {
      refuse(`You’ve tried ${upper(word)}.`);
      return;
    }
    busy.value = true;
    try {
      if (!(await api.checkWords([word])).isWord(word)) {
        refuse(describeError('not-a-word', word, about));
        return;
      }
      await straighten();
      const a = attempt(hole, word);
      // Letters typed while it was being played start the next one.
      draft.value = draft.value.slice(word.length);
      notice.value = null;
      announce(`${upper(word)}. ${verdict(a, hole)}`);
      onAttempt(a);
    } catch {
      refuse(describeError('network', undefined, about));
    } finally {
      busy.value = false;
    }
  }
  useTyping(() => void play());

  return (
    <main class="screen turn solo">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <p class="muted small golf-hole">
        Word {hole.number} · Par is {hole.par} letters
        {best && ` · Your best is ${best.word.length}`}
      </p>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title golf-title">
        Find a short hint that could only mean {upper(hole.word)}
      </h1>
      <WordPanel
        id="golf"
        title="The word"
        owner={1}
        giver={2}
        size="small"
        length={hole.word.length}
        facts={knowledge(hole.word.length, [])}
        intro={`The word is ${upper(hole.word)}.`}
        ghost={hole.word}
        clues={[]}
        cluesLabel="Your hints"
        input={{
          word: hint,
          colors,
          slots: hole.word.length + hole.decoys.length,
          open: true,
          active: true,
          label: hint ? `Your hint: ${describeRow(hint, colors)}` : 'Your hint',
          onActivate: () => undefined,
        }}
      />
      {attempts.length > 0 && (
        <ol class="golf-tries" aria-label="Hints you’ve tried, newest first">
          {attempts.toReversed().map((a) => (
            <li key={a.word} class="golf-try">
              <span class="golf-try-tiles" aria-hidden="true">
                {Array.from(a.word, (letter, i) => (
                  <Tile key={i} letter={letter} state={STATE_OF[a.colors[i] ?? 'grey']} small />
                ))}
              </span>
              <span class="visually-hidden">{upper(a.word)}.</span>
              <span class="small">{verdict(a, hole)}</span>
            </li>
          ))}
        </ol>
      )}

      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <Hand hand={view.value?.hand ?? []} />
        <div class="controls-actions">
          <ShuffleButton />
          {(best ?? attempts.length >= STUCK_AFTER) && (
            <button type="button" class="button button--quiet" onClick={onStop}>
              {best ? 'I’m done' : 'Show me'}
            </button>
          )}
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={() => void play()}
          >
            {hint ? `Try ${upper(hint)}` : 'Try a hint'}
          </button>
        </div>
      </div>
    </main>
  );
}

/** What a hint would leave a partner with, naming a few of the words in the way. */
function verdict(a: Attempt, hole: Hole): string {
  const { others } = a;
  if (others.length === 0) return `Only ${upper(hole.word)} fits.`;
  const some = others.slice(0, 2).map(upper);
  const rest = others.length - some.length;
  return rest > 0
    ? `Also fits ${some.join(', ')} and ${rest} more.`
    : `Also fits ${some.join(' and ')}.`;
}

function Result({
  hole,
  best,
  tries,
  onKeepGoing,
}: {
  hole: Hole;
  best: Attempt | undefined;
  tries: number;
  onKeepGoing: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(false);
  const letters = best?.word.length ?? 0;
  const shorter = best !== undefined && letters > hole.par;
  const next = nextHole(hole);
  const spoken = best ? hole.best.filter((w) => w !== best.word) : hole.best;

  async function send(hint: string) {
    const url = location.origin + hintAddress(hole, hint);
    const text = `One hint, ${hint.length} letters. Can you get my 7-letter word?`;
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
        {best ? (
          <TileRow word={best.word} colors={best.colors} label="Your hint" />
        ) : (
          <TileRow word={hole.word} label="The word" />
        )}
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {best ? scoreName(letters, hole.par) : `Par was ${hole.par} letters`}
        </h1>
        {best && (
          <p class="first-lede muted">
            {upper(best.word)} could only mean {upper(hole.word)}. {letters} letters, in {tries}{' '}
            {tries === 1 ? 'try' : 'tries'}.
          </p>
        )}
        {/* While a shorter one is still out there, the answers wait to be asked for. */}
        {spoken.length > 0 &&
          (shorter && !shown ? (
            <button
              type="button"
              class="button button--text"
              onClick={() => {
                setShown(true);
              }}
            >
              Show me the {hole.par}-letter hints
            </button>
          ) : (
            <p class="muted small">
              {best && !shorter ? 'Also works in' : 'Works in'} {hole.par}:{' '}
              {spoken.slice(0, 6).map(upper).join(', ')}
            </p>
          ))}
      </div>
      <div class="first-actions">
        {shorter && !shown && (
          <button type="button" class="button button--primary button--big" onClick={onKeepGoing}>
            Look for a shorter one
          </button>
        )}
        {best && (
          <button
            type="button"
            class={`button button--big${shorter && !shown ? '' : ' button--primary'}`}
            onClick={() => void send(best.word)}
          >
            {copied ? 'Copied' : 'Send your hint to a friend'}
          </button>
        )}
        <button
          type="button"
          class={best ? 'button button--text' : 'button button--primary button--big'}
          onClick={() => {
            go(next ? holeAddress(next) : '/lab');
          }}
        >
          {next ? 'Next word' : 'Back to the lab'}
        </button>
      </div>
    </main>
  );
}
