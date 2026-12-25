import {
  bestHint,
  MAX_TURNS,
  partnerOf,
  sharePlayers,
  turnsTaken,
  type Seat,
} from '@two-down/game';
import { useEffect } from 'preact/hooks';
import { ExtraGame, hasExtra } from '../components/ExtraGame';
import { BestHintNod } from '../components/BestHintNod';
import { ShareCard } from '../components/ShareCard';
import { NextPuzzle } from '../components/NextPuzzle';
import { TurnList } from '../components/TurnList';
import { isOver, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import {
  checkTeam,
  extraNumber,
  goToStart,
  inviteGame,
  loadStats,
  loadToday,
  names,
  notice,
  onDaysPuzzle,
  openPractice,
  openStats,
  playExtra,
  playMode,
  playTogether,
  playToday,
  practice,
  practicing,
  restart,
  seat,
  stats,
  status,
  team,
  today,
  todayViews,
  view,
  viewDate,
} from '../store';
import { GoButton } from '../components/GoButton';
import { Tile } from '@two-down/ui';

/** The end of the day's game: how it went, both words, and every move. */
export function ResultsScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const live = playMode.value === 'live';
  const phoneToday = today.value;
  // Practice and extra games don't count: no share card, no stats. The one an invite opened with does.
  const practiceGame = practicing.value;
  const extraGame = live && extraNumber.value !== null && !inviteGame.value;
  const daily = !practiceGame && !extraGame;
  // Two phones: today's game is already in the team's stats, so load where it leaves them.
  useEffect(() => {
    if (!live) return;
    // How many extra games are left, now that this one's over, and the team's day once it's past midnight.
    void checkTeam();
    // And whether today's puzzle is still there for the two of them.
    void loadToday(team.value?.id);
    if (!daily) return;
    stats.value = undefined;
    void loadStats();
  }, [live, daily, phoneToday]);
  const v = view.value;
  if (!v) return null;
  const won = status.value === 'won';
  const turns = turnsTaken(v.turns);
  const n = names.value;

  // Two phones go by the team's day. Yesterday's game can end after today's, with nothing left to point to.
  const now = (live ? team.value?.today : null) ?? phoneToday;
  const todays = live && team.value ? todayViews.value.get(team.value.id) : null;
  // An invite's game, or yesterday's, leaves today's to play.
  const before = live ? extraNumber.value !== null || viewDate.value < now : viewDate.value < now;
  const todaysLeft = before && !isOver(todays);
  const todaysOpen = todaysLeft && (!live || onDaysPuzzle(team.value) || !!todays?.turns.length);

  // In the order the win leaves them, so neither passes over the other: yours is the lower one.
  const order: Seat[] = live ? [partnerOf(v.seat), v.seat] : [1, 2];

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
        {order.map((s, row) => (
          <li key={s} style={{ '--row': row }}>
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
                  data-arrives={`won-${s === 1 ? i : i + (v.words[1]?.length ?? 0)}`}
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
          length={v.lengths[1]}
          turns={v.turns}
          won={won}
          maxTurns={MAX_TURNS}
          players={sharePlayers(n, live ? v.seat : null)}
        />
      )}

      {live && daily && (
        // Its line is there from the start, so nothing moves when the numbers come.
        <p class={`results-stats muted small${stats.value ? '' : ' results-stats--loading'}`}>
          {won &&
            stats.value &&
            stats.value.pair.streak > 1 &&
            `${stats.value.pair.streak} days in a row · `}
          <button
            type="button"
            class="link-button"
            onClick={() => {
              openStats();
            }}
          >
            All stats
          </button>
        </p>
      )}

      {turns > 0 && (
        <section aria-labelledby="turns-title" class="results-turns">
          <h2 id="turns-title" class="section-label">
            Turn by turn
          </h2>
          <TurnList turns={v.turns} names={n} />
        </section>
      )}

      {live && !practiceGame && !todaysLeft && <ExtraGame t={team.value} />}
      {!practiceGame && (daily || todaysOpen) && (
        <NextPuzzle
          today={now}
          open={todaysOpen}
          names={n}
          me={live ? v.seat : null}
          onPlay={() => {
            if (live) void playTogether(team.value?.id, now);
            else playToday();
          }}
        />
      )}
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
        {live && !practiceGame && !todaysOpen && (todaysLeft || hasExtra(team.value)) && (
          <GoButton
            class="button button--quiet"
            doing="Opening your game"
            onClick={() =>
              void (todaysLeft ? playTogether(team.value?.id, now) : playExtra(team.value?.id))
            }
          >
            Play again
          </GoButton>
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

const MARK_NAMES: Record<Seat, string> = { 1: 'purple dot', 2: 'blue diamond' };

/**
 * Which mark is whose, for reading the share card: "● You  ◆ Sam" on two
 * phones, both names on one. Seat colors stay the same all game, so this is
 * the key to the marks in the card and in the pasted 🟣🔷 text.
 */
function WhoIsWho({ live }: { live: boolean }) {
  const n = names.value;
  const me = seat.value;
  const them = partnerOf(me);
  // On one phone, seat 1 first; on two, you first.
  const order: Seat[] = live ? [me, them] : [1, 2];
  const label = (s: Seat) => (live && s === me ? 'You' : n[s]);
  const spoken = live
    ? `You’re the ${MARK_NAMES[me]}, ${n[them]} is the ${MARK_NAMES[them]}.`
    : `${n[1]} is the ${MARK_NAMES[1]}, ${n[2]} is the ${MARK_NAMES[2]}.`;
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
