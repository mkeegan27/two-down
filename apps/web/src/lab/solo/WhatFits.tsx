import { BackButton } from '@two-down/ui';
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
import { go, path } from '../path';
import { clearTyping, isRealWord, refuse, useLetters } from '../table';
import { BadLink } from './BadLink';
import { fits, POSSIBLE, readRiddle, riddleAddress, RIDDLES, type Riddle } from './rules';

/** /lab/what-fits/3 is a hint, to find every word it could mean. */
export function WhatFits() {
  const riddle = readRiddle(path.value);
  if (!riddle) return <BadLink again="/lab/what-fits" />;
  return <Play key={path.value} riddle={riddle} />;
}

function Play({ riddle }: { riddle: Riddle }) {
  const [found, setFound] = useState<readonly string[]>([]);
  const [ended, setEnded] = useState(false);
  if (ended) return <Result riddle={riddle} found={found} />;
  return (
    <Round
      riddle={riddle}
      found={found}
      onFind={(word) => {
        setFound([...found, word]);
        if (found.length + 1 === riddle.fits.length) setEnded(true);
      }}
      onEnd={() => {
        setEnded(true);
      }}
    />
  );
}

function Round({
  riddle,
  found,
  onFind,
  onEnd,
}: {
  riddle: Riddle;
  found: readonly string[];
  onFind: (word: string) => void;
  onEnd: () => void;
}) {
  const length = POSSIBLE[0]?.length ?? 0;
  useLetters(length);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [missed, setMissed] = useState(false);
  const { hint, colors } = riddle;
  const total = riddle.fits.length;
  const clues = [{ word: hint, colors: [...colors] }];
  const facts = knowledge(length, clues);
  const typed = guessDraft.value;

  async function guess() {
    if (busy.value) return;
    const word = guessDraft.value;
    if (word.length !== length) {
      refuse(describeError('wrong-length', undefined, { partner: '', length }));
      return;
    }
    if (found.includes(word)) {
      refuse(`You already have ${upper(word)}.`);
      return;
    }
    busy.value = true;
    if (riddle.fits.includes(word)) {
      await straighten(true);
      await wave();
      clearTyping();
      announce(`${upper(word)} fits. ${found.length + 1} of ${total} found.`);
      onFind(word);
    } else if (await isRealWord(word)) {
      setMissed(true);
      refuse(
        fits(hint, colors, word)
          ? `${upper(word)} fits too, but it’s a rarer word than we’re after.`
          : `${upper(word)} doesn’t fit the colors.`,
      );
    }
    busy.value = false;
  }
  useTyping(() => void guess());

  return (
    <main class="screen turn solo">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title count-title">
        {total === 1 ? 'Only one word is possible' : `${total} words are possible`}
      </h1>
      <p class="muted">
        {total === 1 ? 'What is it?' : `Find them all. ${found.length} of ${total} so far.`}
      </p>
      <WordPanel
        id="fits"
        title="The word"
        owner={2}
        giver={1}
        size="big"
        length={length}
        facts={facts}
        clues={clues}
        cluesLabel="The hint"
        input={{
          word: typed,
          colors: Array.from(typed, (letter, i) =>
            facts.known[i] === letter ? ('green' as const) : undefined,
          ),
          slots: length,
          active: true,
          label: typed
            ? `Your guess: ${upper(typed)}, ${typed.length} of ${length} letters`
            : `Your guess, ${length} letters`,
          onActivate: () => undefined,
        }}
      />
      {found.length > 0 && (
        <ul class="found" aria-label="Words you’ve found">
          {found.map((word) => (
            <li key={word}>{upper(word)}</li>
          ))}
        </ul>
      )}
      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <GuessKeys letters={facts.letters} />
        <div class="controls-actions">
          {(missed || found.length > 0) && (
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
            onClick={() => void guess()}
          >
            Guess
          </button>
        </div>
      </div>
    </main>
  );
}

function Result({ riddle, found }: { riddle: Riddle; found: readonly string[] }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const total = riddle.fits.length;
  const missed = riddle.fits.filter((w) => !found.includes(w));
  const next = RIDDLES[riddle.number];
  return (
    <main class="home first">
      <div class="first-intro solo-done">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {missed.length > 0
            ? `You found ${found.length} of ${total}`
            : total === 1
              ? 'You got it'
              : `You got all ${total}`}
        </h1>
        {found.map((word) => (
          <TileRow key={word} word={word} label="Found" />
        ))}
        {missed.length > 0 && (
          <p class="muted">
            {found.length > 0 ? 'Also possible' : 'Possible'}: {missed.map(upper).join(', ')}
          </p>
        )}
      </div>
      <div class="first-actions">
        <button
          type="button"
          class="button button--primary button--big"
          onClick={() => {
            go(next ? riddleAddress(next.number) : '/lab');
          }}
        >
          {next ? 'Next hint' : 'Back to the lab'}
        </button>
      </div>
    </main>
  );
}
