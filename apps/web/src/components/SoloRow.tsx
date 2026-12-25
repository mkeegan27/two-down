import { Tile } from '@two-down/ui';
import { useMemo } from 'preact/hooks';
import { openLab } from '../lib/lab';
import { loadSolo } from '../lib/storage';
import { busy } from '../store';
import { GoButton } from './GoButton';

const GAME = '/lab/down-to-one';

/** Whether this phone has a word to offer in it. */
export function hasSolo(): boolean {
  const { words, next } = loadSolo();
  return words.length > 0 && next !== null;
}

/**
 * Down to one, on the start screen of a phone that has cleared a word in it. A
 * slim row, or while there's nothing to do in the game with your partner
 * (`waitingFor`), a card with the next word and the main button.
 */
export function SoloRow({ waitingFor }: { waitingFor: string | null }) {
  const { words, next } = useMemo(loadSolo, []);
  if (words.length === 0) return null;
  const play = () => void openLab(next ? `${GAME}/${next.id}` : `${GAME}/words`);
  const count = `${words.length} ${words.length === 1 ? 'word' : 'words'}`;
  const library = (
    <button
      type="button"
      class="link-button"
      disabled={busy.value}
      onClick={() => void openLab(`${GAME}/words`)}
    >
      Your words
    </button>
  );

  if (waitingFor === null || !next) {
    return (
      <section class="yesterday solo-row" aria-labelledby="solo-title">
        <div>
          <h2 id="solo-title" class="yesterday-title">
            Down to one
          </h2>
          <p class="solo-row-more muted small">
            {count} · {library}
          </p>
        </div>
        {next && (
          <GoButton class="button" label="Play Down to one" onClick={play}>
            Play
          </GoButton>
        )}
      </section>
    );
  }
  return (
    <section class="today-card solo-card" aria-labelledby="solo-title">
      <h2 id="solo-title" class="solo-card-title">
        While you wait for {waitingFor}
      </h2>
      <p class="visually-hidden">Next word: {next.word.toUpperCase()}.</p>
      <div class="word-so-far-row" aria-hidden="true">
        {Array.from(next.word, (letter, i) => (
          <Tile key={i} letter={letter} variant="ghost" />
        ))}
      </div>
      <GoButton class="button button--primary button--big" doing="Opening the game" onClick={play}>
        Play Down to one
      </GoButton>
      <p class="today-status muted small">
        {count} · {library}
      </p>
    </section>
  );
}
