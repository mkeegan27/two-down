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

/** Something to do while a partner has the move: they've played it before, and there's a word left. */
export const maySoloLead = () => hasSoloWords() && progress().next !== null;

/** Whether this phone has cleared any. */
export const hasSoloWords = () => progress().words.length > 0;

/**
 * Down to one, the game for one player, on the start screen. A slim row, whoever's
 * turn it is, so nothing under it moves when the turn does.
 */
export function SoloRow() {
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

  return (
    <section class="side-row solo-row" aria-labelledby="solo-title">
      <div>
        <h2 id="solo-title" class="side-row-title">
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
