import {
  currentSeat,
  EXTRA_LENGTH,
  puzzleLabel,
  turnsTaken,
  wordLengthOn,
  type PlayerView,
  type TeamInfo,
  type Turn,
} from '@two-down/game';
import { useEffect, useMemo } from 'preact/hooks';
import { ExtraGame, playedOut } from '../components/ExtraGame';
import { FootLinks } from '../components/FootLinks';
import { GameMenu } from '../components/GameMenu';
import { GoButton } from '../components/GoButton';
import { Opens } from '../components/Opens';
import { PlayButton } from '../components/PlayButton';
import { HowToButton } from '../components/HowToButton';
import { shortDate } from '../lib/daily';
import { JoinIcon, PhoneIcon, ShelfButton } from '../components/ShelfButton';
import { maySoloLead, SoloRow } from '../components/SoloRow';
import { WaitingPage, WaitingWords } from '../components/Waiting';
import { InAppWarning } from '../components/InAppWarning';
import { useFocusOnMount } from '../lib/focus';
import type { TodayGames } from '../lib/api';
import { isOver, unlessFull } from '../lib/describe';
import { Robot } from '../components/Robot';
import { BOT_ID, isBot } from '../lib/bot';
import { knowledge } from '../lib/knowledge';
import { openInviteLabels } from '../lib/invite-labels';
import { nextGame, partnerName } from '../lib/next-game';
import { findScores } from '../lib/lab';
import { turnsSeen } from '../lib/storage';
import {
  busy,
  firstVisit,
  game,
  homeTeam,
  justJoined,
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
 * Today's puzzle as one card, headed by whose turn it is, with one big button into the
 * game you play most. Chips pick who you're playing with (your saved partner
 * first); one phone, joining with a code and how to play are a shelf of small
 * blocks at the bottom.
 *
 * It's always about the game that's next with the partner picked, so nobody
 * has to know why their words aren't the day's. That's the one an invite
 * opened with, then the daily, then as many more as they like. Once the daily
 * is over, the big button offers another, and "See the daily" stays a link.
 * If one of them has had the daily with someone else, the pair's game for the
 * day is on other words, so it's called an extra game.
 *
 * Picking another partner only changes what's in the card. What one has and
 * another doesn't goes at its foot, so the chips and the button stay put.
 */
function Today() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const todayIso = today.value;
  const label = puzzleLabel(todayIso);
  const all = teams.value ?? [];
  const invites = openInviteLabels(all);
  const t = homeTeam.value;
  const { n, view, dayOver, again, theirMove } = nextGame(t);
  // The card is about the extra game while one's going, so the day's needs its own way in.
  const seeDays = again || (n !== null && dayOver);
  const daily = onDaysPuzzle(t);
  const length = n === null && daily ? wordLengthOn(todayIso) : EXTRA_LENGTH;
  const yesterday = t ? yesterdayGames.value.get(t.id) : null;
  const before = yesterday?.extra !== undefined && yesterday.extra === n ? null : yesterday;

  const teamId = t?.id;
  useEffect(() => {
    if (teamId) void loadToday(teamId);
  }, [teamId, todayIso]);

  const waiting = t && theirMove ? partnerName(t) : null;
  // As it was when the screen opened, like the row itself.
  const solo = useMemo(maySoloLead, []);
  const soloFirst = waiting !== null && solo;
  useEffect(() => void findScores(), []);

  // A game that's been started has more to say than the shelf's short name.
  const onePhone = !game.value
    ? null
    : localOver.value
      ? 'See the one-phone game'
      : 'Continue on one phone';

  return (
    <main class="home">
      <div class="home-bar">
        <h1 ref={headingRef} tabIndex={-1} class="home-title">
          <span class="mark-square home-mark" aria-hidden="true">
            <span class="mark-number">2</span>
            <b>D</b>
          </span>
          2 Down
        </h1>
        <GameMenu nudge={t} teamsLink />
      </div>

      <InAppWarning />
      <section class="today-card" aria-labelledby="today-title">
        <div class="today-head">
          <CardTitle t={label ? t : null} view={view ?? null} date={shortDate(todayIso)} />
          <p class="muted">
            {!label
              ? 'The first puzzle isn’t ready yet.'
              : [
                  // An invite’s game comes before the daily, and it’s neither.
                  n === null ? (daily ? 'Daily' : 'Extra game') : dayOver && 'Extra game',
                  length !== EXTRA_LENGTH && label,
                  `${length} letters each`,
                ]
                  .filter(Boolean)
                  .join(', ')}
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
                    <span>{partnerName(team) ?? invites.get(team.id) ?? 'New partner'}</span>
                    {team.waiting && team.id !== t?.id && (
                      <span class="who-turn">
                        <span class="visually-hidden">, your turn</span>
                      </span>
                    )}
                  </label>
                ))}
                <label class="who-option">
                  <input
                    type="radio"
                    name="playing-with"
                    checked={isBot(t)}
                    onChange={() => {
                      pickHomeTeam(BOT_ID);
                    }}
                  />
                  <span>
                    <Robot />
                  </span>
                </label>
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
                  <span>New</span>
                </button>
              </div>
            </fieldset>

            {teamsLoading.value ? (
              <>
                <button type="button" class="button button--big button--blank" disabled>
                  <span class="visually-hidden">Loading…</span>
                </button>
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
              </>
            ) : (
              <PlayButton t={t} quiet={soloFirst} />
            )}
            <Opens
              open={
                teamsLoading.value || teamsUnknown.value || (!!t && !isBot(t) && partnerJoined(t))
              }
              class="opens--status"
            >
              {teamsUnknown.value ? (
                <p class="today-status muted small">
                  {unlessFull('Couldn’t reach 2 Down. Check your connection.')}
                </p>
              ) : (
                // Empty while loading, so it's already the height of its links.
                <div class="today-status muted small">
                  {!teamsLoading.value && t && !isBot(t) && (
                    <p class="today-links">
                      {seeDays && (
                        <button
                          type="button"
                          class="link-button"
                          disabled={busy.value}
                          onClick={() => void playTogether(t.id, t.today)}
                        >
                          {daily
                            ? 'See the daily'
                            : n === null
                              ? 'See the extra game'
                              : 'See the first extra game'}
                        </button>
                      )}
                      <button
                        type="button"
                        class="link-button"
                        onClick={() => {
                          openGames(t.id);
                        }}
                      >
                        Your games
                      </button>
                    </p>
                  )}
                </div>
              )}
            </Opens>
            <Opens open={!!before} waiting={todayLoading.value}>
              {t && before && <Yesterday t={t} game={before} />}
            </Opens>
            <Opens open={isOver(view) && playedOut(t)} waiting={todayLoading.value}>
              <ExtraGame t={t} />
            </Opens>
            {notice.value && (
              <p class="status status--error" role="alert">
                {notice.value}
              </p>
            )}
          </>
        )}
      </section>

      <SoloRow />

      <div class="shelf">
        {label && (
          <>
            <ShelfButton
              icon={<PhoneIcon />}
              label={onePhone ? undefined : 'Play on one phone'}
              onClick={play}
            >
              {onePhone ?? 'One phone'}
            </ShelfButton>
            <ShelfButton
              icon={<JoinIcon />}
              onClick={() => {
                notice.value = null;
                screen.value = 'code';
              }}
            >
              Join with a code
            </ShelfButton>
          </>
        )}
        <HowToButton shelf />
      </div>
      <div class="foot-links">
        <FootLinks />
      </div>
    </main>
  );
}

/** Yesterday's game, left unfinished: one more day to finish it, under the way into today's. */
function Yesterday({ t, game }: { t: TeamInfo; game: NonNullable<TodayGames['yesterday']> }) {
  const yourMove = currentSeat(game.view) === game.view.seat;
  return (
    <GoButton
      class="button button--big"
      doing="Opening your game"
      onClick={() => void (game.extra ? playExtra(t.id) : playTogether(t.id, game.date))}
    >
      {yourMove ? 'Finish yesterday’s game' : 'See yesterday’s game'}
    </GoButton>
  );
}

type Hint = Extract<Turn, { kind: 'hint' }>;

/**
 * The top of the card: whose turn it is, in the biggest type on the screen, with
 * the day over it. With nobody to take turns with, the day is the title.
 */
function CardTitle({
  t,
  view,
  date,
}: {
  t: TeamInfo | null;
  view: PlayerView | null;
  date: string;
}) {
  const loading = teamsLoading.value || todayLoading.value;
  const unknown = !loading && todayUnknown.value;
  const turn = t && !loading && !unknown ? turnTitle(t, view) : null;
  const joined = t && (justJoined.value === t.id ? partnerName(t) : null);
  return (
    <>
      {(t !== null || loading) && (
        <p class="today-over muted small">
          {loading ? (
            <WaitingWords
              key="wait"
              first={todayLoading.value ? 'Checking your game…' : 'Loading…'}
              shown
            />
          ) : unknown ? (
            'Couldn’t check your game.'
          ) : isBot(t) ? (
            'On your own'
          ) : joined ? (
            `${joined} joined`
          ) : (
            date
          )}
        </p>
      )}
      <h2 id="today-title" class={`today-title ${turn?.theirs ? 'muted' : ''}`}>
        <Blank waiting={loading}>
          {turn ? (
            <span class="today-turn">
              {turn.name && isBot(t) ? (
                // In one piece with its ’s: a drawing is never too long to fit.
                <span>
                  <Robot />
                  {turn.words}
                </span>
              ) : (
                <>
                  {turn.name && <span class="today-name">{turn.name}</span>}
                  {turn.words}
                </>
              )}
            </span>
          ) : loading ? (
            'Your turn'
          ) : (
            date
          )}
        </Blank>
      </h2>
    </>
  );
}

/** Where the game stands, as a title: "Your turn", "Sam’s turn", "Solved in 6 turns". */
function turnTitle(
  t: TeamInfo,
  view: PlayerView | null,
): { name?: string; words: string; theirs?: boolean } {
  if (!partnerJoined(t)) return { words: 'Not joined yet', theirs: true };
  const name = partnerName(t) ?? 'Partner';
  const yours = !!view && currentSeat(view) === view.seat;
  if (!view || view.turns.length === 0) {
    if (!view) return { words: isBot(t) ? 'New game' : 'Not started' };
    return yours ? { words: 'You go first' } : { name, words: ' goes first', theirs: true };
  }
  if (view.status === 'won') return { words: `Solved in ${turnsTaken(view.turns)} turns` };
  if (view.gaveUp) return { words: 'Words revealed' };
  return yours ? { words: 'Your turn' } : { name, words: '’s turn', theirs: true };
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
        {solved ? 'Your word' : 'Your word so far'}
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
