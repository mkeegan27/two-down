import { MAX_TURNS, type Seat } from '@two-down/game';
import { useEffect } from 'preact/hooks';
import { ShareCard } from '../components/ShareCard';
import { PairNumbers } from '../components/StatNumbers';
import { TurnList } from '../components/TurnList';
import { upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import {
  goToStart,
  loadStats,
  names,
  openStats,
  playMode,
  restart,
  stats,
  status,
  view,
  viewDate,
} from '../store';

/** The end of the day's game: how it went, both words, and every move. */
export function ResultsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const live = playMode.value === 'live';
  // Two phones: today's game is already in the team's stats, so show where it leaves them.
  useEffect(() => {
    if (!live) return;
    stats.value = undefined;
    void loadStats();
  }, [live]);
  const v = view.value;
  if (!v) return null;
  const won = status.value === 'won';
  const turns = v.turns.length;
  const n = names.value;

  let score: string;
  if (!won) score = `Ended after ${turns} ${turns === 1 ? 'turn' : 'turns'}.`;
  else if (turns <= MAX_TURNS) score = `${turns} of ${MAX_TURNS} turns.`;
  else score = `${turns} turns, ${turns - MAX_TURNS} past the ${MAX_TURNS}-turn cap.`;

  return (
    <main class="screen results">
      <h1 ref={headingRef} tabIndex={-1} class="results-title">
        {won ? 'Solved together' : 'The words were…'}
      </h1>
      <p class="results-score">{score}</p>

      <ul class="results-words">
        {([1, 2] as Seat[]).map((s) => (
          <li key={s} class={`seat-mark seat-mark--${s}`}>
            {n[s]}’s word: <strong>{upper(v.words[s] ?? '')}</strong>
            {v.solved[s] ? ', solved' : v.gaveUp ? ', not solved' : ''}
          </li>
        ))}
      </ul>

      <ShareCard date={viewDate.value} turns={v.turns} won={won} maxTurns={MAX_TURNS} />

      {live && stats.value && (
        <section aria-labelledby="stats-title" class="results-stats">
          <h2 id="stats-title" class="visually-hidden">
            Your stats
          </h2>
          <PairNumbers pair={stats.value.pair} />
          <button type="button" class="button button--text" onClick={openStats}>
            All stats
          </button>
        </section>
      )}

      {turns > 0 && (
        <section aria-labelledby="turns-title" class="results-turns">
          <h2 id="turns-title" class="section-label">
            Turn by turn
          </h2>
          <TurnList turns={v.turns} names={n} />
        </section>
      )}

      <div class="actions">
        {!live && (
          <button type="button" class="button button--quiet" onClick={restart}>
            Play it again
          </button>
        )}
        <button type="button" class="button button--primary" onClick={goToStart}>
          Done
        </button>
      </div>
    </main>
  );
}
