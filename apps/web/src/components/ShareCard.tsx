import {
  puzzleLabel,
  shareRows,
  shareScore,
  shareText,
  type IsoDate,
  type SharePlayers,
  type Turn,
} from '@two-down/game';
import { useEffect, useState } from 'preact/hooks';
import { msUntilMidnight, untilSpoken, untilText } from '../lib/daily';
import { announce } from '../store';

/**
 * The share card: the game's shape, with no letters, and a button that
 * shares it as emoji text (or copies it where a phone can't share). The
 * card drawn here is decorative; the turn list below it says it in words.
 */
export function ShareCard({
  date,
  turns,
  won,
  maxTurns,
  players,
}: {
  date: IsoDate;
  turns: readonly Turn[];
  won: boolean;
  maxTurns: number;
  players: SharePlayers;
}) {
  const label = puzzleLabel(date);
  const [copied, setCopied] = useState(false);
  const text = shareText({ date, turns, won, maxTurns, players, url: location.origin });

  async function share() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (error) {
        // Closing the share sheet isn't a failure.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      announce('Copied. Paste it anywhere.');
    } catch {
      announce('Couldn’t copy the result.');
    }
  }

  return (
    <section class="share" aria-label="Share your result">
      <div class="share-card" aria-hidden="true">
        <p class="share-card-head">
          <span>{label ? `2 Down · ${label}` : '2 Down'}</span>
          <span class="share-card-score">{shareScore(turns.length, won, maxTurns)}</span>
        </p>
        <p class="share-players">
          {players.map((p) => (
            <span key={p.seat} class={`share-player seat-mark seat-mark--${p.seat}`}>
              {p.name}
            </span>
          ))}
        </p>
        <ol class="share-rows">
          {shareRows(turns).map((row, i) => (
            <li key={i} class="share-row">
              <span class={`share-dot share-dot--${row.seat}`} />
              {row.kind === 'hint' ? (
                row.colors.map((c, n) => <span key={n} class={`share-square share-square--${c}`} />)
              ) : (
                <span class="share-mark">
                  {row.kind === 'guess' ? (row.correct ? '✅' : '❌') : '➖'}
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
      <button
        type="button"
        class="button button--primary button--wide"
        onClick={() => void share()}
      >
        {copied ? 'Copied' : 'Share'}
      </button>
      <NextPuzzle />
    </section>
  );
}

/** "Next puzzle in 7h 12m", kept up to date while the screen is open. */
function NextPuzzle() {
  const [ms, setMs] = useState(() => msUntilMidnight());
  useEffect(() => {
    const id = setInterval(() => {
      setMs(msUntilMidnight());
    }, 30_000);
    return () => {
      clearInterval(id);
    };
  }, []);
  return (
    <p class="next-puzzle muted">
      <span aria-hidden="true">Next puzzle in {untilText(ms)}</span>
      <span class="visually-hidden">Next puzzle in {untilSpoken(ms)}</span>
    </p>
  );
}
