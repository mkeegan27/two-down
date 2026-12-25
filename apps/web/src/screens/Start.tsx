import {
  currentSeat,
  EXTRA_LENGTH,
  partnerOf,
  puzzleLabel,
  turnsTaken,
  wordLengthOn,
  type PlayerView,
  type TeamInfo,
  type Turn,
} from '@two-down/game';
import { useEffect, useMemo } from 'preact/hooks';
import { ExtraGame, hasExtra } from '../components/ExtraGame';
import { FootLinks } from '../components/FootLinks';
import { GameMenu } from '../components/GameMenu';
import { GoButton } from '../components/GoButton';
import { HowToButton } from '../components/HowToButton';
import { shortDate } from '../lib/daily';
import { maySoloLead, SoloRow } from '../components/SoloRow';
import { WaitingPage, WaitingWords } from '../components/Waiting';
import { InAppWarning } from '../components/InAppWarning';
import { useFocusOnMount } from '../lib/focus';
import type { TodayGames } from '../lib/api';
import { isOver } from '../lib/describe';
import { knowledge } from '../lib/knowledge';
import { findScores } from '../lib/lab';
import { turnsSeen } from '../lib/storage';
import {
  busy,
  extraViews,
  firstVisit,
  game,
  homeTeam,
  leadingExtra,
  loadToday,
  localOver,
  notice,
  onDaysPuzzle,
  openingLink,
  openGames,
  partnerJoined,
  pickHomeTeam,
  play,
  playExtra,
  playTogether,
  playWithSomeoneNew,
  retryTeams,
  screen,
  teams,
  teamsLoading,
  teamsUnknown,
  today,
  todayLoading,
  todayUnknown,
  todayViews,
  yesterdayGames,
} from '../store';
import { Blank, Tile, useCover } from '@two-down/ui';
import { FirstVisit } from './FirstVisit';

/** The start screen, or on a first visit, what the game is and how to begin. */
export function StartScreen() {
  if (openingLink.value) return <Opening />;
  return firstVisit.value && puzzleLabel(today.value) ? <FirstVisit /> : <Today />;
}

/** A link goes straight into a game: a quiet page until it's there. */
function Opening() {
  return <WaitingPage>Opening your game</WaitingPage>;
}

/**
 * Today's puzzle as one card, with one big button into the
 * game you play most. Chips pick who you're playing with (your saved partner
 * first); one phone and joining with a code sit under the card; how to play
 * is a sheet, a tap away.
 *
 * It's always about the game that's next with the partner picked, so nobody
 * has to know why their words aren't the day's. That's the one an invite
 * opened with, then the day's, then as many more as they like. Once they've
 * played, the big button offers another, and the last one becomes a link. The
 * day's results keep a link while another game is going.
 */
function Today() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const todayIso = today.value;
  const label = puzzleLabel(todayIso);
  const all = teams.value ?? [];
  const t = homeTeam.value;
  const todays = t ? todayViews.value.get(t.id) : undefined;
  const extra = t ? extraViews.value.get(t.id) : undefined;
  const going = t?.extra?.open ?? null;
  // An extra game comes first if it's from today, or once the day's is over.
  const n = !isOver(extra) && (isOver(todays) || leadingExtra(t) !== null) ? going : null;
  const view = n === null ? todays : extra;
  const again = isOver(view) && hasExtra(t);
  // The card is about the extra game while one's going, so the day's needs its own way in.
  const daysBehind = n !== null && isOver(todays);
  const length = n === null && onDaysPuzzle(t) ? wordLengthOn(todayIso) : EXTRA_LENGTH;
  const yesterday = t ? yesterdayGames.value.get(t.id) : null;
  const before = yesterday?.extra !== undefined && yesterday.extra === n ? null : yesterday;

  const teamId = t?.id;
  useEffect(() => {
    if (teamId) void loadToday(teamId);
  }, [teamId, todayIso]);

  // Their partner's move: nothing for them to do in this game until it's made.
  const theirMove = view && !isOver(view) && currentSeat(view) !== view.seat;
  const waiting = t && theirMove ? partnerName(t) : null;
  // As it was when the screen opened, like the row itself.
  const solo = useMemo(maySoloLead, []);
  const soloFirst = waiting !== null && solo;
  useEffect(() => void findScores(), []);

  const onePhone = !game.value
    ? 'Play on one phone'
    : localOver.value
      ? 'See the one-phone game'
      : 'Continue on one phone';

  return (
    <main class="home">
      <div class="home-bar">
        <h1 ref={headingRef} tabIndex={-1} class="home-title">
          <span class="home-mark" aria-hidden="true">
            <span class="mark-number">2</span>D
          </span>
          2 Down
        </h1>
        <GameMenu nudge={t} teamsLink />
      </div>

      <InAppWarning />
      {t && before && <Yesterday t={t} game={before} />}
      <section class="today-card" aria-labelledby="today-title">
        <div class="today-head">
          <h2 id="today-title" class="today-title">
            {shortDate(todayIso)}
          </h2>
          <p class="muted">
            {!label
              ? 'The first puzzle isn’t ready yet.'
              : `${length === EXTRA_LENGTH ? '' : `${label} · `}${length} letters each`}
          </p>
        </div>

        {label && (
          <>
            <WordSoFar
              team={t}
              game={n === null ? todayIso : `extra-${n}`}
              length={length}
              view={view ?? null}
              waiting={teamsLoading.value || todayLoading.value}
            />

            {(all.length > 0 || teamsLoading.value) && (
              <fieldset class="who">
                <legend class="section-label">Playing with</legend>
                <div class="who-chips">
                  {teamsLoading.value && (
                    <Blank waiting order={length}>
                      <span class="who-option">Partner</span>
                    </Blank>
                  )}
                  {all.map((team) => (
                    <label key={team.id} class="who-option">
                      <input
                        type="radio"
                        name="playing-with"
                        checked={team.id === t?.id}
                        onChange={() => {
                          pickHomeTeam(team.id);
                        }}
                      />
                      <span>{partnerName(team) ?? 'New partner'}</span>
                      {team.waiting && team.id !== t?.id && (
                        <span class="who-turn">
                          <span class="visually-hidden">, your turn</span>
                        </span>
                      )}
                    </label>
                  ))}
                  <button
                    type="button"
                    class="who-new"
                    disabled={teamsLoading.value}
                    onClick={() => void playWithSomeoneNew()}
                  >
                    <svg
                      aria-hidden="true"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.5"
                      stroke-linecap="round"
                    >
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    New
                  </button>
                </div>
              </fieldset>
            )}

            {teamsLoading.value ? (
              <>
                <button type="button" class="button button--big button--blank" disabled>
                  <span class="visually-hidden">Loading…</span>
                </button>
                <p class="today-status muted small">
                  <WaitingWords first="Loading…" />
                </p>
              </>
            ) : teamsUnknown.value ? (
              <>
                <button
                  type="button"
                  class="button button--primary button--big"
                  onClick={retryTeams}
                >
                  Try again
                </button>
                <p class="today-status muted small">
                  Couldn’t reach 2 Down. Check your connection.
                </p>
              </>
            ) : (
              <GoButton
                class={`button button--big ${soloFirst ? 'button--quiet-main' : 'button--primary'}`}
                doing={partnerJoined(t) ? 'Opening your game' : undefined}
                onClick={() =>
                  void (again || (n !== null && partnerJoined(t))
                    ? playExtra(t?.id)
                    : playTogether(t?.id))
                }
              >
                {again
                  ? `Play again with ${(t && partnerName(t)) ?? 'them'}`
                  : soloFirst
                    ? 'See your game'
                    : playLabel(t, view)}
              </GoButton>
            )}
            {t && partnerJoined(t) && (
              <p class="today-status muted small">
                {todayLoading.value ? (
                  <WaitingWords first="Checking your game…" shown />
                ) : todayUnknown.value ? (
                  'Couldn’t check your game.'
                ) : (
                  statusLine(t, view ?? null)
                )}
                {' · '}
                {(again || daysBehind) && (
                  <>
                    <button
                      type="button"
                      class="link-button"
                      disabled={busy.value}
                      onClick={() => void playTogether(t.id, t.today)}
                    >
                      {daysBehind ? 'Today’s results' : 'See game'}
                    </button>
                    {' · '}
                  </>
                )}
                <button
                  type="button"
                  class="link-button"
                  onClick={() => {
                    openGames(t.id);
                  }}
                >
                  Stats
                </button>
              </p>
            )}
            {notice.value && (
              <p class="status status--error" role="alert">
                {notice.value}
              </p>
            )}
          </>
        )}
      </section>

      {isOver(view) && <ExtraGame t={t} />}
      <SoloRow waitingFor={waiting} />

      {label && (
        <div class="home-more">
          <button type="button" class="button button--quiet button--wide" onClick={play}>
            {onePhone}
          </button>
          <button
            type="button"
            class="button button--text"
            onClick={() => {
              notice.value = null;
              screen.value = 'code';
            }}
          >
            Join with a code
          </button>
        </div>
      )}

      <HowToButton length={label ? wordLengthOn(todayIso) : 7} />
      <div class="foot-links">
        <FootLinks />
      </div>
    </main>
  );
}

/** Yesterday's game, left unfinished: one more day to finish it, without hiding today's. */
function Yesterday({ t, game }: { t: TeamInfo; game: NonNullable<TodayGames['yesterday']> }) {
  return (
    <section class="yesterday" aria-labelledby="yesterday-title">
      <div>
        <h2 id="yesterday-title" class="yesterday-title">
          Yesterday’s with {partnerName(t) ?? 'your partner'}
        </h2>
        <p class="muted small">{statusLine(t, game.view)}</p>
      </div>
      <GoButton
        class="button"
        label="Finish yesterday’s game"
        onClick={() => void (game.extra ? playExtra(t.id) : playTogether(t.id, game.date))}
      >
        Finish
      </GoButton>
    </section>
  );
}

type Hint = Extract<Turn, { kind: 'hint' }>;

function partnerName(t: TeamInfo): string | null {
  return t.names[partnerOf(t.seat)];
}

/** "Play with Sam", or what fits before anyone has joined, or once it's over. */
function playLabel(t: TeamInfo | null, view: PlayerView | null | undefined): string {
  if (!t) return 'Play on two phones';
  const name = partnerName(t);
  if (t.hint) return 'See your invite';
  if (!partnerJoined(t) || !name) return 'Invite your partner';
  // One line on the narrowest phone, so it's the height of the block it replaces.
  // Who it's with is just above, under "Playing with".
  if (isOver(view)) return 'See today’s game';
  // They opened last night's invite this morning: that game comes first.
  if (t.late) return 'Finish yesterday’s game';
  return `Play with ${name}`;
}

/** Where today's game stands: "Your turn.", "Sam's turn.", "Solved in 6 turns." */
function statusLine(t: TeamInfo, view: PlayerView | null): string {
  const name = partnerName(t) ?? 'Your partner';
  if (!view || view.turns.length === 0) {
    if (!view) return 'Not started yet.';
    return currentSeat(view) === view.seat ? 'You go first.' : `${name} goes first.`;
  }
  if (view.status === 'won') return `Solved together in ${turnsTaken(view.turns)} turns.`;
  if (view.gaveUp) return 'The words were revealed.';
  if (currentSeat(view) !== view.seat) return `${name}’s turn.`;
  const last = view.turns.at(-1);
  return last?.seat === view.seat ? 'Your turn.' : `${name} played. Your turn.`;
}

/**
 * Your word as the hints have filled it in so far: the letters pinned to
 * their spot, blanks for the rest. Before the game starts, all blanks.
 * Letters from a hint you haven't opened yet are set down askew, and turn
 * straight as you go in.
 */
function WordSoFar({
  team,
  game,
  length,
  view,
  waiting,
}: {
  team: TeamInfo | null;
  /** Which of their games it's for: the day, or `extra-3`. */
  game: string;
  length: number;
  view: PlayerView | null;
  /** Whether it's still being fetched: blank blocks cover it until then. */
  waiting: boolean;
}) {
  const cover = useCover(waiting);
  const me = view?.seat;
  const solved = view && me ? view.words[me] : null;
  const hints = view
    ? view.turns.filter((t): t is Hint => t.kind === 'hint' && t.seat !== view.seat)
    : [];
  const size = view && me ? view.lengths[me] : length;
  const { known } = knowledge(size, hints);
  const letters = solved ? Array.from(solved) : known;
  const seenTurns = (team && turnsSeen(team.id, game)) ?? 0;
  const { known: knownBefore } = knowledge(
    size,
    hints.filter((h) => view && view.turns.indexOf(h) < seenTurns),
  );
  const isNew = letters.map((l, i) => !solved && l !== null && knownBefore[i] === null);
  const found = letters.filter((l) => l !== null).length;
  const spoken = solved
    ? `Your word: ${solved.toUpperCase()}.`
    : `Your word so far: ${found} of ${letters.length} letters found.`;
  return (
    <div class="word-so-far">
      <p class="section-label muted" aria-hidden="true">
        Your word so far
      </p>
      {!waiting && <p class="visually-hidden">{spoken}</p>}
      <div class="word-so-far-row" aria-hidden="true">
        {letters.map((l, i) => {
          if (cover) {
            // The letters are under the blocks already, so they aren't dropped in as well.
            return (
              <Blank key={i} waiting={waiting} order={i}>
                {l ? (
                  <Tile letter={l} state="right" pending={!!isNew[i] && !busy.value} />
                ) : (
                  <Tile letter="" variant="open" />
                )}
              </Blank>
            );
          }
          if (!l) return <Tile key={i} letter="" variant="open" />;
          if (!isNew[i]) {
            const spot = `mine-${i}`;
            return <Tile key={i} letter={l} state="right" data-leaves={spot} data-arrives={spot} />;
          }
          const delay = `${200 + isNew.slice(0, i).filter(Boolean).length * 90}ms`;
          return (
            <span key={i} class="tile-slot" style={{ '--delay': delay }}>
              <Tile letter={l} state="right" pending={!busy.value} delay={delay} />
            </span>
          );
        })}
      </div>
    </div>
  );
}
