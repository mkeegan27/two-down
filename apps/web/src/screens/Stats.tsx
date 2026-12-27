import { MAX_TURNS, type LifetimeStats, type PlayerStats, type Seat } from '@two-down/game';
import { BestHintNod } from '../components/BestHintNod';
import { PairNumbers, PlayerNumbers, TurnChart } from '../components/StatNumbers';
import { WaitingWords } from '../components/Waiting';
import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { longDate } from '../lib/daily';
import { tryAgain } from '../lib/describe';
import { closeStats, loadStats, stats, team, teamNames } from '../store';

const NO_SOLVES: PlayerStats = {
  played: 0,
  solved: 0,
  averageSolvedOn: null,
  solvedOn: Array.from({ length: MAX_TURNS + 1 }, () => 0),
  firstTry: 0,
  bestHints: 0,
  oneHintSolves: 0,
};

/** Holds every number's place, under blank blocks, until the real ones are here. */
const PLACEHOLDER: LifetimeStats = {
  pair: {
    played: 1,
    won: 1,
    streak: 0,
    longestStreak: 0,
    averageTurns: null,
    distribution: [],
  },
  players: { 1: NO_SOLVES, 2: NO_SOLVES },
  latest: null,
  bestHint: null,
  bestHintOn: null,
};

/**
 * Lifetime stats for a two-phone team: the pair's played, solved and
 * streaks, a graph of the turn each player solved on, their numbers side by
 * side, and the best hint ever.
 */
export function StatsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const waiting = stats.value === undefined;
  const s = waiting ? PLACEHOLDER : stats.value;
  const t = team.value;
  const names = t?.names ?? { 1: null, 2: null };
  const me = t?.seat ?? 1;
  // This phone's player first.
  const seats: [Seat, Seat] = me === 1 ? [1, 2] : [2, 1];
  const anySolves = s ? s.players[1].solved + s.players[2].solved > 0 : false;

  return (
    <main class="screen stats" aria-busy={waiting}>
      <BackButton onClick={closeStats} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Stats
      </h1>

      {waiting && (
        <p class="stats-wait muted small" role="status">
          <WaitingWords first="Loading…" />
        </p>
      )}
      {s === null && (
        <div class="stats-error">
          <p class="status status--error" role="alert">
            Couldn’t load your stats. {tryAgain()}
          </p>
          <button type="button" class="button" onClick={() => void loadStats()}>
            Try again
          </button>
        </div>
      )}

      {s && (
        <>
          <section class="stats-section" aria-labelledby="together-title" aria-hidden={waiting}>
            <h2 id="together-title" class="section-label">
              {names[1] && names[2] ? `${names[1]} & ${names[2]}` : 'Together'}
            </h2>
            <PairNumbers pair={s.pair} waiting={waiting} />
            {waiting || anySolves ? (
              <>
                <h3 id="chart-title" class="section-label">
                  Turns to solve
                </h3>
                <TurnChart
                  players={s.players}
                  seats={seats}
                  names={teamNames.value}
                  labelledBy="chart-title"
                  waiting={waiting}
                />
              </>
            ) : (
              <p class="muted">
                {s.pair.played === 0
                  ? 'Finish a game together to start your stats.'
                  : 'Solve a word to start your graph.'}
              </p>
            )}
          </section>

          {s.pair.played > 0 && (
            <section class="stats-section" aria-labelledby="players-title" aria-hidden={waiting}>
              <h2 id="players-title" class="visually-hidden">
                Each of you
              </h2>
              <PlayerNumbers
                players={s.players}
                seats={seats}
                names={teamNames.value}
                labelledBy="players-title"
                waiting={waiting}
              />
            </section>
          )}

          {s.bestHint && s.bestHintOn && (
            <div class="stats-section">
              <BestHintNod
                best={s.bestHint}
                answer={s.bestHint.answer}
                title="Best hint ever"
                whose={
                  s.bestHint.hint.seat === me
                    ? 'Your'
                    : `${names[s.bestHint.hint.seat] ?? 'Your partner'}’s`
                }
              >
                <p class="muted">{longDate(s.bestHintOn)}</p>
              </BestHintNod>
            </div>
          )}
        </>
      )}
    </main>
  );
}
