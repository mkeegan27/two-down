import { partnerOf, turnsTaken, type PastGame, type Seat } from '@two-down/game';
import { BackButton, Blank, Tile, useCover } from '@two-down/ui';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GoButton } from '../components/GoButton';
import { PlayButton } from '../components/PlayButton';
import { PairNumbers } from '../components/StatNumbers';
import { WaitingWords } from '../components/Waiting';
import { listDate } from '../lib/daily';
import { isOver, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { nextGame } from '../lib/next-game';
import {
  goToStart,
  loadGames,
  loadOlderGames,
  loadStats,
  notice,
  openPastGame,
  openStats,
  pastGames,
  stats,
  team,
  teamNames,
  today,
} from '../store';

const NO_NUMBERS = {
  played: 1,
  won: 1,
  streak: 0,
  longestStreak: 0,
  averageTurns: null,
  distribution: [],
};
/** As long as most words are. */
const NO_WORD = ' '.repeat(7);
/** Cards to hold a place for while the games load. */
const PLACES = [0, 1, 2];

/**
 * Every game a pair has finished, newest first, under the numbers they add up
 * to. The full stats are a tap further, and each game opens its results.
 */
export function GamesScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const listRef = useRef<HTMLUListElement>(null);
  const page = pastGames.value;
  const waiting = page === undefined;
  const failed = page === null || stats.value === null;
  const me = team.value?.seat ?? 1;
  const them = teamNames.value[partnerOf(me)];
  const games = page?.games ?? [];
  const { view, again, theirMove } = nextGame(team.value ?? null);
  // Whether the notice is about older games, so it shows by the button that asked for them.
  const [olderFailed, setOlderFailed] = useState(false);

  // Older games take the place of the button that asked for them, so focus goes to the first.
  const shownRef = useRef(games.length);
  useEffect(() => {
    const before = shownRef.current;
    shownRef.current = games.length;
    if (before === 0 || games.length <= before) return;
    listRef.current?.children[before]
      ?.querySelector<HTMLElement>('button')
      ?.focus({ preventScroll: true });
  }, [games.length]);

  return (
    <main class="screen stats games" aria-busy={waiting && !failed}>
      <BackButton onClick={goToStart} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        You & {them}
      </h1>

      {failed ? (
        <div class="stats-error">
          <p class="status status--error" role="alert">
            Couldn’t load your games. Check your connection and try again.
          </p>
          <button
            type="button"
            class="button"
            onClick={() => {
              void loadStats();
              void loadGames();
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div aria-hidden={!stats.value}>
            <PairNumbers pair={stats.value?.pair ?? NO_NUMBERS} waiting={!stats.value} />
          </div>
          <p class="games-stats">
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

          {/* With nothing left to start, the daily is already first on the list. */}
          {(again || !isOver(view)) && (
            <div class="list-next">
              <PlayButton t={team.value ?? null} quiet={theirMove} />
              {!olderFailed && <Notice />}
            </div>
          )}

          <section class="games-section" aria-labelledby="games-title">
            <div class="games-head">
              <h2 id="games-title" class="section-label">
                Your games
              </h2>
              {waiting ? (
                <p class="muted small" role="status">
                  <WaitingWords first="Loading…" />
                </p>
              ) : (
                <p class="games-key small" aria-hidden="true">
                  <span class={`seat-mark seat-mark--${me}`}>You</span>
                  <span class={`games-key-name seat-mark seat-mark--${partnerOf(me)}`}>{them}</span>
                </p>
              )}
            </div>
            {!waiting && games.length === 0 ? (
              <p class="muted">Finish a game together and it’ll show up here.</p>
            ) : (
              <ul ref={listRef} class="games-list" aria-hidden={waiting}>
                {(waiting ? PLACES : games).map((_, i) => (
                  <li key={i}>
                    <GameCard played={games[i]} me={me} them={them} order={4 + i * 4} />
                  </li>
                ))}
              </ul>
            )}
            {olderFailed && <Notice />}
            {page?.more && (
              <GoButton
                class="button button--quiet button--wide"
                doing="Loading"
                onClick={() => {
                  setOlderFailed(false);
                  void loadOlderGames().then(() => {
                    setOlderFailed(notice.value !== null);
                  });
                }}
              >
                Show older games
              </GoButton>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Notice() {
  if (!notice.value) return null;
  return (
    <p class="status status--error" role="alert">
      {notice.value}
    </p>
  );
}

/** A game on the list: its day, both words and how many turns they took. Blank until it's here. */
function GameCard({
  played,
  me,
  them,
  order,
}: {
  played: PastGame | undefined;
  me: Seat;
  them: string;
  /** Its blocks' place in line, for lifting in turn. */
  order: number;
}) {
  const waiting = !played;
  // An eighth letter has no block while it loads, so it gets one to pop off with the rest.
  const covered = useCover(waiting) !== null;
  const view = played?.view;
  const won = !view || view.status === 'won';
  const turns = view ? turnsTaken(view.turns) : 0;
  const unit = turns === 1 ? 'turn' : 'turns';
  const day = !played || played.date === today.value ? 'Today' : listDate(played.date, today.value);
  const isExtra = played?.extra !== undefined && !played.invite;
  const word = (s: Seat) => view?.words[s] ?? '';
  const spoken = [
    isExtra ? `${day}, extra game.` : `${day}.`,
    `Your word: ${upper(word(me))}${view?.solved[me] ? '' : ', not solved'}.`,
    `${them}’s word: ${upper(word(partnerOf(me)))}${view?.solved[partnerOf(me)] ? '' : ', not solved'}.`,
    won ? `${turns} ${unit}.` : 'Revealed.',
  ].join(' ');

  return (
    <button
      type="button"
      class="game-card"
      disabled={waiting}
      onClick={() => {
        if (played) openPastGame(played);
      }}
    >
      {played && <span class="visually-hidden">{spoken}</span>}
      <span class="game-card-main" aria-hidden="true">
        <span class="game-card-date">
          <Blank waiting={waiting} order={order}>
            <span>
              {day}
              {isExtra && <span class="muted"> · Extra game</span>}
            </span>
          </Blank>
        </span>
        <span class="game-card-words">
          {([me, partnerOf(me)] as const).map((s, row) => (
            <span key={s} class="game-card-word">
              <span class={`share-dot share-dot--${s}`} />
              <span class="game-card-tiles">
                {Array.from(word(s) || NO_WORD, (letter, i) => (
                  <Blank key={i} waiting={waiting} covered={covered} order={order + 1 + row + i}>
                    <Tile
                      letter={letter}
                      state={!view || view.solved[s] ? 'right' : undefined}
                      variant={!view || view.solved[s] ? undefined : 'plain'}
                      small
                    />
                  </Blank>
                ))}
              </span>
            </span>
          ))}
        </span>
      </span>
      <span class="game-card-score" aria-hidden="true">
        <Blank waiting={waiting} order={order + 3}>
          {won ? (
            <span class="game-card-turns">
              <span class="game-card-number">{turns}</span>
              <span class="muted">{unit}</span>
            </span>
          ) : (
            <span class="muted">Revealed</span>
          )}
        </Blank>
      </span>
    </button>
  );
}
