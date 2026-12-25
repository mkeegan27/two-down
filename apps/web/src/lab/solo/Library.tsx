import { BackButton, Tile } from '@two-down/ui';
import { useLayoutEffect, useState } from 'preact/hooks';
import { colorWord, type SoloWord } from '@two-down/game';
import { describeRow, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { STATE_OF } from '../../lib/tile-state';
import { TileRow } from '../../components/TileRow';
import { go, goHome } from '../path';
import { targetAddress, TARGETS } from './rules';
import { bestOf, cleared, letters, scores, scoreText, shortestKnown } from './scores';

export const LIBRARY = '/down-to-one/words';

/** Marks a word as opened from the library, so Back returns there. */
const FROM_WORDS = { from: 'words' };
export const openedFromWords = () =>
  (history.state as Partial<typeof FROM_WORDS> | null)?.from === FROM_WORDS.from;

/** Whether an address is the library, or one word in it. */
export function readLibrary(pathname: string): { word: SoloWord | undefined } | null {
  const [, , page, id = ''] = pathname.split('/');
  return page === 'words' ? { word: cleared(id) } : null;
}

const targetOf = (id: string) => TARGETS.find((t) => t.id === id);

/** The word last opened, so coming back finds it where it was. */
let opened: { id: string; y: number } | null = null;

/** Every word you've cleared, newest first, with your best hints under it. */
export function Library() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const from = opened;
  useLayoutEffect(() => {
    if (from) window.scrollTo(0, from.y);
    opened = null;
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // As it was when it opened: words from another phone wait until next time, so nothing moves.
  const [{ words, next }] = useState(() => scores.value);
  const count = (test: (w: SoloWord) => boolean) => words.filter(test).length;

  return (
    <main class="screen library">
      <BackButton onClick={goHome} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Your words
      </h1>
      {words.length === 0 ? (
        <>
          <p class="muted">Get a word down to one, and it’s kept here with your best hint.</p>
          <button
            type="button"
            class="button button--primary button--wide"
            onClick={() => {
              go(targetAddress('1'));
            }}
          >
            Play
          </button>
        </>
      ) : (
        <>
          <dl class="stat-numbers">
            <Stat value={words.length} label="Words" />
            <Stat value={count((w) => bestOf(w).length === 1)} label="In one hint" />
            <Stat
              value={count((w) => shortestKnown(targetOf(w.id), bestOf(w)))}
              label="Shortest known"
            />
          </dl>
          {next && (
            <div class="list-next">
              <NextWord id={next.id} primary />
            </div>
          )}
          <ul class="library-list">
            {words.toReversed().map((w) => (
              <Row key={w.id} entry={w} arrives={from?.id === w.id} />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

/** On to the next word that hasn't been cleared. */
function NextWord({ id, primary = false }: { id: string; primary?: boolean }) {
  return (
    <button
      type="button"
      class={`button ${primary ? 'button--primary button--big' : 'button--text'}`}
      onClick={() => {
        go(targetAddress(id), FROM_WORDS);
      }}
    >
      Next word
    </button>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div class="stat">
      <dt class="stat-label">{label}</dt>
      <dd class="stat-value">{value}</dd>
    </div>
  );
}

function Row({ entry, arrives }: { entry: SoloWord; arrives: boolean }) {
  const { id, word } = entry;
  const best = bestOf(entry);
  const star = shortestKnown(targetOf(id), best);
  return (
    <li>
      <button
        type="button"
        class="library-word"
        onClick={(event) => {
          opened = { id, y: window.scrollY };
          // Only this word's tiles travel to its page. Naming every row's would be slow.
          const tiles = event.currentTarget.querySelectorAll<HTMLElement>('.library-tiles .tile');
          tiles.forEach((tile, i) => (tile.dataset.leaves = `word-${i}`));
          go(`${LIBRARY}/${id}`);
        }}
      >
        <span class="library-line">
          <span class="visually-hidden">{upper(word)}.</span>
          <span class="step-tiles library-tiles" aria-hidden="true">
            {Array.from(word, (letter, i) => (
              <Tile
                key={i}
                letter={letter}
                state="right"
                small
                {...(arrives ? { 'data-arrives': `word-${i}` } : {})}
              />
            ))}
          </span>
          <span class="library-score">{scoreText(best)}</span>
        </span>
        <span class="library-line">
          <Hints word={word} hints={best} />
          <span class="muted small library-note">
            {star ? '★ Shortest known' : best.length > 1 ? 'Can you do it in one?' : ''}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Hints in their colors, one after another. */
export function Hints({ word, hints }: { word: string; hints: readonly string[] }) {
  return (
    <span class="library-hints">
      {hints.map((hint) => {
        const colors = colorWord(hint, word);
        return (
          <span key={hint}>
            <span class="visually-hidden">{describeRow(hint, colors)}</span>
            <span class="step-tiles" aria-hidden="true">
              {Array.from(hint, (letter, i) => (
                <Tile key={i} letter={letter} state={STATE_OF[colors[i] ?? 'grey']} small />
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** What there is to aim for, if anything better is known. */
export function aim(id: string, best: readonly string[]): string | null {
  const fewest = targetOf(id)?.fewest;
  if (fewest === undefined) return null;
  if (best.length > 1) return 'One hint can do it.';
  return letters(best) > fewest ? `There’s a ${fewest}-letter hint that does it.` : null;
}

/** One word: your best, how you got there, and another go at it. */
export function WordPage({ word }: { word: SoloWord }) {
  const [entry] = useState(word);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { id, bests } = entry;
  const best = bestOf(entry);
  const better = aim(id, best);
  const star = shortestKnown(targetOf(id), best);
  const next = scores.value.next;
  // With nothing left to beat, the next word is the main thing to do.
  const nextFirst = star && next !== null;
  return (
    <main class="screen word-page">
      <BackButton
        onClick={() => {
          opened ??= { id, y: 0 };
          go(LIBRARY);
        }}
      />
      <TileRow word={entry.word} label="The word" travels="word" />
      <div class="centered">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {scoreText(best)}
        </h1>
        <p class="muted">Your best so far</p>
      </div>
      <h2 class="section-label">{bests.length > 1 ? 'Your bests' : 'Your best'}</h2>
      <ol class="library-list">
        {bests.toReversed().map((hints) => (
          <li key={hints.join()} class="library-line library-best">
            <Hints word={entry.word} hints={hints} />
            <span class="library-score">{scoreText(hints)}</span>
          </li>
        ))}
      </ol>
      <div class="first-actions">
        {(better ?? star) && (
          <p class="centered">{better ?? '★ That’s the shortest hint we know of.'}</p>
        )}
        {nextFirst && <NextWord id={next.id} primary />}
        <button
          type="button"
          class={`button ${nextFirst ? 'button--text' : 'button--primary button--big'}`}
          onClick={() => {
            go(targetAddress(id));
          }}
        >
          {better ? 'Beat your best' : 'Play it again'}
        </button>
        {next && !nextFirst && <NextWord id={next.id} />}
      </div>
    </main>
  );
}
