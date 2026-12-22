import { bestHint, MAX_TURNS, partnerOf, sharePlayers, type Seat } from '@two-down/game';
import { useEffect } from 'preact/hooks';
import { ExtraGame } from '../components/ExtraGame';
import { BestHintNod } from '../components/BestHintNod';
import { ShareCard } from '../components/ShareCard';
import { PairNumbers } from '../components/StatNumbers';
import { TurnList } from '../components/TurnList';
import { upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import {
  checkTeam,
  extraNumber,
  goToStart,
  loadStats,
  names,
  notice,
  openPractice,
  openStats,
  playMode,
  practice,
  practicing,
  restart,
  seat,
  stats,
  status,
  team,
  view,
  viewDate,
} from '../store';
import { Tile } from '@two-down/ui';

/** The end of the day's game: how it went, both words, and every move. */
export function ResultsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const live = playMode.value === 'live';
  // Practice and extra games aren't the daily: no share card, no stats.
  const practiceGame = practicing.value;
  const extraGame = live && extraNumber.value !== null;
  const daily = !practiceGame && !extraGame;
  // Two phones: today's game is already in the team's stats, so show where it leaves them.
  useEffect(() => {
    if (!live) return;
    // How many extra games are left, now that this one's over.
    void checkTeam();
    if (!daily) return;
    stats.value = undefined;
    void loadStats();
  }, [live, daily]);
  const v = view.value;
  if (!v) return null;
  const won = status.value === 'won';
  const turns = v.turns.length;
  const n = names.value;

  const best = bestHint(v.turns);

  let score: string;
  if (!won) score = `Ended after ${turns} ${turns === 1 ? 'turn' : 'turns'}.`;
  else if (turns <= MAX_TURNS) score = `${turns} of ${MAX_TURNS} turns.`;
  else score = `${turns} turns, ${turns - MAX_TURNS} past the ${MAX_TURNS}-turn cap.`;

  return (
    <main class="screen results">
      <WhoIsWho live={live} />
      {!daily && <p class="results-tag">{practiceGame ? 'Practice game' : 'Extra game'}</p>}
      <h1 ref={headingRef} tabIndex={-1} class="results-title">
        {won ? 'Solved together' : 'The words were…'}
      </h1>
      <p class="results-score">{score}</p>

      <ul class="results-words">
        {([1, 2] as Seat[]).map((s) => (
          <li key={s} style={{ '--row': s - 1 }}>
            <p class={`results-word-label seat-mark seat-mark--${s}`}>
              {n[s]}’s word
              <span class="visually-hidden">: {upper(v.words[s] ?? '')}</span>
              {v.solved[s] ? (
                <span class="visually-hidden">, solved</span>
              ) : v.gaveUp ? (
                ', not solved'
              ) : (
                ''
              )}
            </p>
            <span class="results-word" aria-hidden="true">
              {Array.from(v.words[s] ?? '', (letter, i) => (
                <Tile
                  key={i}
                  letter={letter}
                  state={v.solved[s] ? 'right' : undefined}
                  variant={v.solved[s] ? undefined : 'plain'}
                  delay={`calc(300ms + var(--row) * 200ms + ${i * 45}ms)`}
                />
              ))}
            </span>
          </li>
        ))}
      </ul>

      {best && (
        <BestHintNod
          best={best}
          whose={live && best.hint.seat === v.seat ? 'Your' : `${n[best.hint.seat]}’s`}
        />
      )}

      {daily && (
        <ShareCard
          date={viewDate.value}
          turns={v.turns}
          won={won}
          maxTurns={MAX_TURNS}
          players={sharePlayers(n, live ? v.seat : null)}
        />
      )}

      {live && daily && stats.value && (
        <section aria-labelledby="stats-title" class="results-stats">
          <h2 id="stats-title" class="visually-hidden">
            Your stats
          </h2>
          <PairNumbers pair={stats.value.pair} />
          <button
            type="button"
            class="button button--text"
            onClick={() => {
              openStats();
            }}
          >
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

      {live && !practiceGame && <ExtraGame t={team.value} />}
      {notice.value && (
        <p class="status status--error" role="alert">
          {notice.value}
        </p>
      )}

      <div class="actions">
        {!live && (
          <button type="button" class="button button--quiet" onClick={restart}>
            Play it again
          </button>
        )}
        {practiceGame && practice.value?.unlocked && (
          <button type="button" class="button button--quiet" onClick={openPractice}>
            Practice again
          </button>
        )}
        <button type="button" class="button button--primary" onClick={goToStart}>
          Done
        </button>
      </div>
    </main>
  );
}

const COLOR_NAMES: Record<Seat, string> = { 1: 'purple', 2: 'blue' };

/**
 * Which dot is whose, for reading the share card: "● You  ● Sam" on two
 * phones, both names on one. Seat colors stay the same all game, so this is
 * the key to the dots in the card and in the pasted 🟣🔵 text.
 */
function WhoIsWho({ live }: { live: boolean }) {
  const n = names.value;
  const me = seat.value;
  const them = partnerOf(me);
  // On one phone, seat 1 first; on two, you first.
  const order: Seat[] = live ? [me, them] : [1, 2];
  const label = (s: Seat) => (live && s === me ? 'You' : n[s]);
  const spoken = live
    ? `You’re the ${COLOR_NAMES[me]} dot, ${n[them]} is ${COLOR_NAMES[them]}.`
    : `${n[1]} is the ${COLOR_NAMES[1]} dot, ${n[2]} is ${COLOR_NAMES[2]}.`;
  return (
    <p class="who-is-who">
      {order.map((s) => (
        <span key={s} aria-hidden="true" class={`who-chip seat-mark seat-mark--${s}`}>
          {label(s)}
        </span>
      ))}
      <span class="visually-hidden">{spoken}</span>
    </p>
  );
}
