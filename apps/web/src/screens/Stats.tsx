import { type Seat } from '@two-down/game';
import { BestHintNod } from '../components/BestHintNod';
import {
  HintNumbers,
  PairNumbers,
  PlayerNumbers,
  TurnChart,
  average,
} from '../components/StatNumbers';
import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { longDate } from '../lib/daily';
import { closeStats, loadStats, stats, team } from '../store';

/**
 * Lifetime stats for a two-phone team: the pair's played, solved and
 * streaks with a chart of turns to solve, then each player's own word, then
 * how their hints have done, side by side, and the best one ever.
 */
export function StatsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const s = stats.value;
  const t = team.value;
  const names = t?.names ?? { 1: null, 2: null };
  const me = t?.seat ?? 1;
  // This phone's player first.
  const seats: [Seat, Seat] = me === 1 ? [1, 2] : [2, 1];
  const latestWin = s?.latest?.result === 'won' ? s.latest.turns : null;

  return (
    <main class="screen stats">
      <BackButton onClick={closeStats} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Stats
      </h1>

      {s === undefined && <p class="muted">Loading…</p>}
      {s === null && (
        <div class="stats-error">
          <p class="status status--error" role="alert">
            Couldn’t load your stats. Check your connection and try again.
          </p>
          <button type="button" class="button" onClick={() => void loadStats()}>
            Try again
          </button>
        </div>
      )}

      {s && (
        <>
          <section class="stats-section" aria-labelledby="together-title">
            <h2 id="together-title" class="section-label">
              {names[1] && names[2] ? `${names[1]} & ${names[2]}` : 'Together'}
            </h2>
            <PairNumbers pair={s.pair} />
            {s.pair.won > 0 ? (
              <>
                <h3 id="chart-title" class="section-label">
                  Turns to solve <span class="muted">· average {average(s.pair.averageTurns)}</span>
                </h3>
                <TurnChart pair={s.pair} latest={latestWin} labelledBy="chart-title" />
              </>
            ) : (
              <p class="muted">
                {s.pair.played === 0
                  ? 'Finish a game together to start your stats.'
                  : 'Solve a game together to start your chart.'}
              </p>
            )}
          </section>

          {s.pair.played > 0 && (
            <section class="stats-section" aria-labelledby="players-title">
              <h2 id="players-title" class="visually-hidden">
                Each of you
              </h2>
              {seats.map((seat) => (
                <div key={seat} class="stats-player">
                  <h3 class={`section-label seat-mark seat-mark--${seat}`}>
                    {names[seat] ?? `Player ${seat}`}
                    {seat === me && <span class="muted"> (you)</span>}
                  </h3>
                  <PlayerNumbers player={s.players[seat]} />
                </div>
              ))}
            </section>
          )}

          {s.pair.played > 0 && (
            <section class="stats-section" aria-labelledby="hints-title">
              <h2 id="hints-title" class="section-label">
                Hints you’ve given
              </h2>
              <HintNumbers
                players={s.players}
                seats={seats}
                names={{ 1: names[1] ?? 'Player 1', 2: names[2] ?? 'Player 2' }}
                labelledBy="hints-title"
              />
              {s.bestHint && s.bestHintOn && (
                <BestHintNod
                  best={s.bestHint}
                  title="Best hint ever"
                  whose={
                    s.bestHint.hint.seat === me
                      ? 'Your'
                      : `${names[s.bestHint.hint.seat] ?? 'Your partner'}’s`
                  }
                >
                  <p class="muted">{longDate(s.bestHintOn)}</p>
                </BestHintNod>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
