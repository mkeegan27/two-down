import { MAX_TURNS, secretFor, type Seat } from '@two-down/game';
import { FinalBoard } from '../components/Board';
import { TurnList } from '../components/TurnList';
import { upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { game, gaveUp, goToStart, names, restart, status } from '../store';

/** The end of the day's game: how it went, both words, and every move. */
export function ResultsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const g = game.value;
  if (!g) return null;
  const won = status.value === 'won';
  const turns = g.turns.length;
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
            {n[s]}’s word: <strong>{upper(secretFor(g.puzzle, s).word)}</strong>
            {g.solved[s] ? ', solved' : gaveUp.value ? ', not solved' : ''}
          </li>
        ))}
      </ul>

      <FinalBoard game={g} />

      {turns > 0 && (
        <section aria-labelledby="turns-title" class="results-turns">
          <h2 id="turns-title" class="section-label">
            Turn by turn
          </h2>
          <TurnList turns={g.turns} names={n} />
        </section>
      )}

      <div class="actions">
        <button type="button" class="button button--quiet" onClick={restart}>
          Play it again
        </button>
        <button type="button" class="button button--primary" onClick={goToStart}>
          Done
        </button>
      </div>
    </main>
  );
}
