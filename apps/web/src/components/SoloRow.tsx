import { Tile } from '@two-down/ui';
import { useMemo } from 'preact/hooks';
import { openLab } from '../lib/lab';
import { FIRST_SOLO_WORD, loadSolo } from '../lib/storage';
import { busy } from '../store';
import { GoButton } from './GoButton';

const GAME = '/down-to-one';

/** This phone's words, and the next one. None once they've all been cleared. */
function progress() {
  const { words, next } = loadSolo();
  return { words, next: next ?? (words.length === 0 ? FIRST_SOLO_WORD : null) };
}

/** Whether it can be the main thing to do: they've played it before, and there's a word left. */
export const maySoloLead = () => hasSoloWords() && progress().next !== null;

/** Whether this phone has cleared any. */
export const hasSoloWords = () => progress().words.length > 0;

/**
 * Down to one, the game for one player, on the start screen. A slim row, or for
 * someone who has played it, while there's nothing to do in the game with their
 * partner (`waitingFor`), a card with the next word and the main button.
 */
export function SoloRow({ waitingFor }: { waitingFor: string | null }) {
  const { words, next } = useMemo(progress, []);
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

  const more =
    words.length === 0 ? (
      'A word game for one'
    ) : (
      <>
        <span>{count}</span>
        {library}
      </>
    );

  // Until they've tried it, the game with their partner stays the main one.
  if (waitingFor === null || !next || words.length === 0) {
    return (
      <section class="yesterday solo-row" aria-labelledby="solo-title">
        <div>
          <h2 id="solo-title" class="yesterday-title">
            Down to one
          </h2>
          <p class={`muted small ${words.length > 0 ? 'solo-row-more' : ''}`}>{more}</p>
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
      <p class="today-status muted small">{more}</p>
    </section>
  );
}
