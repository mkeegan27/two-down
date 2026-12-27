import { BackButton } from '@two-down/ui';
import { partnerOf } from '@two-down/game';
import { useEffect } from 'preact/hooks';
import { ExtraGame, hasExtra } from '../components/ExtraGame';
import { GameResult, TurnByTurn } from '../components/GameResult';
import { NextPuzzle } from '../components/NextPuzzle';
import { PartnerLeft } from '../components/PartnerLeft';
import { isOver } from '../lib/describe';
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
  partnerJoined,
  playExtra,
  playMode,
  playTogether,
  playToday,
  playWithSomeoneNew,
  practice,
  practicing,
  restart,
  stats,
  status,
  team,
  teams,
  today,
  todayViews,
  view,
  viewDate,
  withBot,
} from '../store';
import { GoButton } from '../components/GoButton';

/** The end of the day's game: how it went, both words, and every move. */
export function ResultsScreen() {
  const live = playMode.value === 'live';
  const phoneToday = today.value;
  // Practice and extra games don't count: no share card, no stats. The one an invite opened with does.
  const practiceGame = practicing.value;
  const extraGame = live && extraNumber.value !== null && !inviteGame.value;
  const bot = withBot.value;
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
  const n = names.value;

  // Two phones go by the team's day. Yesterday's game can end after today's, with nothing left to point to.
  const now = (live ? team.value?.today : null) ?? phoneToday;
  const todays = live && team.value ? todayViews.value.get(team.value.id) : null;
  // An invite's game, or yesterday's, leaves today's to play.
  const before = live ? extraNumber.value !== null || viewDate.value < now : viewDate.value < now;
  const todaysLeft = before && !bot && !isOver(todays);
  const todaysOpen = todaysLeft && (!live || onDaysPuzzle(team.value) || !!todays?.turns.length);

  // Nobody to play the next one with, until someone takes the seat. A practice game has no next one.
  const alone = live && !practiceGame && !!team.value && !partnerJoined(team.value);

  let tag: string | null = 'Daily';
  if (practiceGame) tag = 'Practice game';
  else if (bot) tag = 'Bot game';
  else if (extraGame) tag = 'Extra game';
  else if (live && inviteGame.value) tag = null;
  else if (viewDate.value < now) tag = 'Yesterday’s daily';

  return (
    <main class="screen results">
      <BackButton onClick={goToStart} />
      <GameResult view={v} names={n} live={live} date={viewDate.value} tag={tag} shared={daily} />

      {live && daily && (
        // Its line is there from the start, so nothing moves when the numbers come.
        <p class={`results-stats muted small${stats.value ? '' : ' results-stats--loading'}`}>
          {won && stats.value && stats.value.pair.streak > 1 && (
            <span>{stats.value.pair.streak} days in a row</span>
          )}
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

      <TurnByTurn turns={v.turns} names={n} />

      {alone && <PartnerLeft name={n[partnerOf(v.seat)]} />}
      {live && !practiceGame && !alone && !todaysLeft && <ExtraGame t={team.value} />}
      {!practiceGame && !alone && (daily || todaysOpen) && (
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
      {bot && teams.value?.length === 0 && (
        <section class="next-puzzle" aria-labelledby="friend-title">
          <h2 id="friend-title" class="next-puzzle-title">
            It’s made for two
          </h2>
          <GoButton
            class="button button--wide"
            doing="Dealing your tiles"
            onClick={() => void playWithSomeoneNew()}
          >
            Start a game with a friend
          </GoButton>
        </section>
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
        {live && !practiceGame && !alone && !todaysOpen && (todaysLeft || hasExtra(team.value)) && (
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
        {/* Share is the main button where there is one. */}
        <button
          type="button"
          class={`button ${daily ? '' : 'button--primary'}`}
          onClick={goToStart}
        >
          Done
        </button>
      </div>
    </main>
  );
}
