/**
 * App state, in Preact Signals. Components read these and call the actions
 * below; nothing else changes state.
 *
 * There are two ways to play, and the turn screen can't tell them apart: it
 * draws one `view`, a single player's view of the game.
 *
 * - **One phone**: two players pass a phone. The whole game lives here, and
 *   a hand-off screen between turns covers everything private.
 * - **Two phones**: each player has their own. The game lives in the
 *   server's game room, which sends this phone only its own view over a
 *   WebSocket and referees every move.
 *
 * A game with the **bot** is played like one on two phones, with a room that
 * runs on this phone in place of the server's (see `lib/bot-room.ts`).
 *
 * There's also the **solo round**, a short taste of the game for someone who
 * opens it alone. It lives here and isn't saved (see `lib/solo.ts`).
 */

import { batch, computed, effect, signal } from '@preact/signals';
import {
  addDays,
  applyMove,
  currentSeat,
  firstSeatOn,
  gameStatus,
  moveNumber,
  localToday,
  newGame,
  partnerOf,
  secretFor,
  viewFor,
  type GameState,
  type IsoDate,
  type Knock,
  type Move,
  type PlayerView,
  type RefusalReason,
  type Seat,
  type ServerMessage,
  type Spelling,
  type TeamInfo,
  type LifetimeStats,
  type PastGame,
  type PastGames,
  type TeamView,
  type Turn,
} from '@two-down/game';
import * as api from './lib/api';
import { BOT_ID, BOT_PARTNER, botTeam, isBot, toCount, type BotGame } from './lib/bot';
import * as compose from './lib/compose';
import * as motion from './lib/motion';
import {
  describeError,
  describeFull,
  isOver,
  NOT_CONNECTED,
  describeTurn,
  unlessFull,
  upper,
  whatNext,
  type Names,
} from './lib/describe';
import { sheet, stepsKept, type Place } from './lib/history';
import { canShare, copyInviteLink, sendInvite } from './lib/invite';
import { closeNotices, forgetPushSent, inHomeScreenApp, syncPush } from './lib/push';
import { openRoom, type RoomSocket, type SocketStatus } from './lib/socket';
import { playTune } from './lib/sound';
import { partnerSolves, showSoloWord, soloStep, startSoloGame, withTurnFor, YOU } from './lib/solo';
import {
  clearGame,
  forgetEmptySolo,
  forgetTeam,
  loadHome,
  loadSavedGames,
  loadSavedStats,
  saveGames,
  saveHome,
  saveStats,
  saveSeen,
  turnsSeen,
  loadBotGame,
  loadDraft,
  loadGame,
  loadGuide,
  loadLearned,
  loadNames,
  loadPlayed,
  saveBotGame,
  saveDraft,
  saveGame,
  saveGuide,
  saveLearned,
  saveNames,
  savePlayed,
} from './lib/storage';

export type Screen =
  | 'start'
  // Trying it alone.
  | 'solo'
  // One phone.
  | 'setup'
  | 'handoff'
  // Two phones.
  | 'first-hint'
  | 'send-hint'
  | 'team'
  | 'invite'
  | 'join'
  | 'invited-turn'
  | 'sign-hint'
  | 'code'
  | 'team-settings'
  | 'stats'
  | 'games'
  | 'past-game'
  // Practice games, once a practice link has unlocked the phone.
  | 'practice-unlock'
  | 'practice'
  // Both.
  | 'turn'
  | 'win'
  | 'results'
  | 'about'
  | 'privacy'
  // Down to one, the game for one player (lib/lab.ts).
  | 'lab'
  // Dead ends, each with a way back.
  | 'moved'
  | 'not-here'
  | 'not-found';

/** Today's date on this phone. It moves on at midnight (see `rollOver`). */
export const today = signal<IsoDate>(localToday());

const DEFAULT_NAMES: Names = { 1: 'Player 1', 2: 'Player 2' };

// Nine turns is a target, not a wall: a pair can play on past it, and the real total counts.
const MAX_TURNS: number | null = null;

/** Which game the turn screen is showing. */
export const playMode = signal<'local' | 'live' | 'solo' | 'opening'>('local');
export const screen = signal<Screen>('start');

// One phone.
export const localNames = signal<Names>(loadNames() ?? DEFAULT_NAMES);
/** The day of the one-phone game. Today's, unless a game was on screen at midnight. */
export const localDate = signal<IsoDate>(today.value);
export const game = signal<GameState | null>(loadGame(localDate.value)?.state ?? null);
export const gaveUp = signal(loadGame(localDate.value)?.gaveUp ?? false);

/** The solo round, while it's being played. */
export const soloGame = signal<GameState | null>(null);
/** Whether the partner in it is working out their word from your hint, while you watch. */
export const soloWatching = signal(false);
export const soloView = computed(() => soloGame.value && viewFor(soloGame.value, YOU));
/** The friend who took up this phone's invite during the solo round, by name. */
export const friendJoined = signal<string | null>(null);

/**
 * A game with a friend that's being started: the tiles for the first hint, or
 * for an invited friend's answer to it.
 */
const opening = signal<api.Opening | null>(null);
/** That hint, once it's spelled and waiting to be sent. */
export const openingHint = signal<Extract<Turn, { kind: 'hint' }> | null>(null);
/** The invite this phone is answering, while it plays its first turn before joining. */
const answering = signal<{ code: string; from: string } | null>(null);
/** The answer, from joining with it until the game opens. */
let answer: { team: string; game: string; word: string } | null = null;

// Two phones.
/** What the start screen showed last time. It opens on this, then catches up. */
const lastHome = loadHome();
const lastGames = Object.entries(lastHome?.games ?? {}).filter(([, g]) => g.date === today.value);
/**
 * Every team this phone is on, its saved partner first: as they were last
 * time until the server answers, or undefined if this phone has never asked. A
 * phone can play with someone new without leaving its saved partner.
 */
export const teams = signal<readonly TeamInfo[] | undefined>(lastHome?.teams);
/** The team being played or looked at now: undefined until asked, null if the phone has none. */
export const team = signal<TeamInfo | null | undefined>(undefined);
/** Which teams this phone is on, as text, so it only changes when they do. */
const teamIds = computed(() => teams.value?.map((t) => t.id).join(' ') ?? '');
// With notifications on, a team joined later gets them too.
effect(() => {
  if (teamIds.value) void syncPush(teamIds.value);
});
/** The phone's saved partner's team: the first one it joined or started. */
export const savedTeam = computed(() => teams.value?.[0] ?? null);
/** The team picked on the start screen's "Playing with" chips; the saved partner until one is tapped. */
const pickedId = signal<string | null>(null);
export const homeTeam = computed<TeamInfo | null>(() =>
  pickedId.value === BOT_ID
    ? botTeam(today.value, botNumber())
    : (teams.value?.find((t) => t.id === pickedId.value) ?? savedTeam.value),
);
/** The last game with the bot, going or over. */
const botGame = signal<BotGame | null>(loadBotGame());
/** The one that's going, as the player sees it, or null. */
export const botView = computed<PlayerView | null>(() => {
  if (!botGame.value) return null;
  const { state, gaveUp } = botGame.value;
  const v = viewFor(state, BOT_PARTNER, gaveUp);
  return isOver(v) ? null : v;
});
/** Which game with the bot is next: the one that's going, or a new one. */
const botNumber = () => (botGame.value?.n ?? 0) + (botView.value ? 0 : 1);
/** Whether the start screen is on the bot, whose games it needn't ask the server about. */
const botPicked = computed(() => isBot(homeTeam.value));
/** Whether this phone has ever been on a team or started a one-phone game. */
const played = signal(loadPlayed());
/** Someone opening the game for the first time: the start screen says what it is. */
export const firstVisit = computed(
  () => !played.value && !game.value && (teams.value?.length ?? 0) === 0,
);
/** Each team's game today as this phone sees it, for the start screen: null if not begun. */
export const todayViews = signal<ReadonlyMap<string, PlayerView | null>>(
  new Map(lastGames.map(([id, g]) => [id, g.view])),
);
/** Each team's extra game that's going, as this phone sees it. */
export const extraViews = signal<ReadonlyMap<string, PlayerView | null>>(
  new Map(lastGames.map(([id, g]) => [id, g.extra])),
);
/** The team whose partner joined while this phone was doing something else, until its game is opened. */
export const justJoined = signal<string | null>(null);
/** Whether each team has the day's puzzle today, or words of its own because one of them has had it. */
const dailies = signal<ReadonlyMap<string, boolean>>(
  new Map(lastGames.map(([id, g]) => [id, g.daily])),
);
/** Whether a team's game for the day is the day's puzzle, as far as this phone knows. */
export const onDaysPuzzle = (t: TeamInfo | null | undefined) =>
  !t || (dailies.value.get(t.id) ?? true);
/** Each team's game from yesterday, if it was left unfinished and can still be finished. */
export const yesterdayGames = signal<ReadonlyMap<string, api.TodayGames['yesterday']>>(
  new Map(lastGames.map(([id, g]) => [id, g.yesterday])),
);
/** Whether the server has said which teams this phone is on since the page opened. */
let teamsChecked = false;
/** Whether the last try at that, or at a team's games today, failed. */
const teamsFailed = signal(false);
const todayFailed = signal(false);
/** The start screen doesn't know yet who this phone plays with. */
export const teamsLoading = computed(() => teams.value === undefined && !teamsFailed.value);
/** It couldn't find out who. */
export const teamsUnknown = computed(() => teams.value === undefined && teamsFailed.value);
/** It knows who, but not yet where their game stands: true while asking, false if that failed. */
export const todayLoading = computed(
  () =>
    !!homeTeam.value &&
    !botPicked.value &&
    !todayViews.value.has(homeTeam.value.id) &&
    !todayFailed.value,
);
/** It couldn't find that out either. */
export const todayUnknown = computed(
  () =>
    !!homeTeam.value &&
    !botPicked.value &&
    !todayViews.value.has(homeTeam.value.id) &&
    todayFailed.value,
);
effect(() => {
  if (!teams.value) return;
  const date = today.value;
  const games: Record<string, api.TodayGames> = {};
  for (const { id } of teams.value) {
    const view = todayViews.value.get(id);
    if (view === undefined) continue;
    games[id] = {
      date,
      view,
      daily: dailies.value.get(id) ?? true,
      yesterday: yesterdayGames.value.get(id) ?? null,
      extra: extraViews.value.get(id) ?? null,
    };
  }
  saveHome({ teams: teams.value, games });
});
/** Set while a link goes straight into a game, so the start screen doesn't flash by first. */
export const openingLink = signal(false);
/**
 * Practice games: whether this phone may start them, and the ones it's in.
 * Undefined until asked. Nothing shows any of it until a practice link has
 * unlocked the phone or a partner has invited it to a practice game.
 */
export const practice = signal<api.PracticeStatus | undefined>(undefined);
/** The practice link's key this page was opened with, if any, until it's been used. */
export const practiceKey = signal<string | null>(null);
/** Whether the ⋯ menu offers practice games. */
export const practiceVisible = computed(
  () => (practice.value?.unlocked ?? false) || (practice.value?.games.length ?? 0) > 0,
);
/** Whether the game being played is a practice game. */
export const practicing = computed(() => playMode.value === 'live' && !!team.value?.practice);
/** Whether it's a game with the bot. */
export const withBot = computed(() => playMode.value === 'live' && isBot(team.value));
/** Whether it's one an invite opened with, which counts like a day's. */
export const inviteGame = signal(false);
/** The team whose invite brought this phone to its first game, until it has taken a turn there. */
const guidedTeam = signal<string | null>(loadGuide());
/** Whether the turn on screen is that first one, which is only about giving a hint. */
export const guiding = computed(
  () =>
    playMode.value === 'live' &&
    (extraNumber.value === null || inviteGame.value) &&
    !!team.value &&
    team.value.id === guidedTeam.value &&
    canHint(),
);
/** See `loadLearned`. */
const learned = signal(loadLearned());
/** One player on two phones; on one phone, each seat is someone new. */
const learner = () => (playMode.value === 'live' ? 'two-phones' : `seat-${seat.value}`);
/** Whether this player has yet to choose between a hint and a guess, so it says what a turn is. */
export const newToTurns = computed(() => !learned.value.includes(learner()));
// The server knows who has played, whatever this phone has kept: it may be new, or have been cleared.
effect(() => {
  if (!teams.value?.some((t) => t.knowsTurns)) return;
  const known = learned.peek();
  if (known.includes('two-phones')) return;
  learned.value = [...known, 'two-phones'];
  saveLearned(learned.peek());
});
/** A new player's answer on their guided second turn. `both` if they'd started on both words already. */
const chosen = signal<'hint' | 'guess' | 'both' | null>(null);
/** Whether they've come back to the question, so what's on the screen isn't news. */
export const askedAgain = signal(false);
/**
 * The step of a new player's guided second turn on screen, or null on any other turn. It's their
 * first turn with a hint for them, when there's a choice between giving one and guessing. A game
 * with the bot goes straight to both words.
 */
export const turnStep = computed<'ask' | 'hint' | 'guess' | null>(() => {
  const v = view.value;
  if (playMode.value !== 'live' || withBot.value || guiding.value || !newToTurns.value || !v)
    return null;
  if (!myTurn.value || !canHint() || !canGuess() || !hinted(v) || chosen.value === 'both')
    return null;
  return chosen.value ?? 'ask';
});
/** Whether the player has been given a hint. */
const hinted = (v: PlayerView) => v.turns.some((t) => t.kind === 'hint' && t.seat !== v.seat);
/** The join code this page was opened with, if any. */
export const joinCode = signal<string | null>(api.joinCodeInPath());
export const liveView = signal<PlayerView | null>(null);
export const liveTeam = signal<TeamView | null>(null);
/**
 * What the partner was called, if they left the team while this phone had the game open. The
 * server has forgotten the name, but the game on screen was still played with them.
 */
const leaverName = signal<string | null>(null);
export const connection = signal<SocketStatus>('closed');
/** Whether the partner, whose turn it is, has been sent a notification about it. */
export const partnerNotified = signal(false);
/** On two phones, the seat asking to reveal the words, until the other answers. */
export const revealAsk = signal<Seat | null>(null);
/** The team's lifetime stats: undefined until loaded, null if they couldn't be. */
export const stats = signal<LifetimeStats | null | undefined>(undefined);
/** The screen the stats screen goes back to. */
let statsFrom: Screen = 'start';
/** The team's finished games, as far back as they've been asked for: undefined until loaded, null if they couldn't be. */
export const pastGames = signal<PastGames | null | undefined>(undefined);
/** What to do about it, if they couldn't be. */
export const gamesTrouble = signal('');
/** The last game each team finished on this phone, which its saved list may not have yet. */
const justFinished = new Map<string, string>();
/** The one of them being looked at. */
export const pastGame = signal<PastGame | null>(null);
let socket: RoomSocket | null = null;
/**
 * The date of the room the socket is in. A reconnect asks for this same room,
 * so a game on screen at midnight stays put until it's left (see `rollOver`).
 */
const roomDate = signal<IsoDate | null>(null);
/** The number of the extra game the socket is in, or null in a day's room. */
export const extraNumber = signal<number | null>(null);
/** The game the socket is in, for telling one's draft from another's. */
const roomKey = computed(() =>
  extraNumber.value === null ? roomDate.value : `extra-${extraNumber.value}`,
);
/** True from sending a move until the server plays or refuses it. */
let moveInFlight = false;
/** How many moves this phone has sent, so a late timer knows whose answer it was waiting for. */
let movesSent = 0;

/** The hint being spelled this turn. */
export const draft = signal<compose.Draft>([]);
/** The guess being typed this turn, lowercase. */
export const guessDraft = signal('');
/**
 * How each hand is laid out on screen, after a shuffle, keyed by its letters
 * (one phone holds two hands). Missing means the order it was dealt in.
 */
const handOrders = signal<ReadonlyMap<string, readonly number[]>>(new Map());
/** Which word the keyboard is typing into: the partner's (a hint) or your own (a guess). */
export const mode = signal<'hint' | 'guess'>('hint');
/** A short line above the keys: why a move was refused, or what went wrong. */
export const notice = signal<string | null>(null);
/** A notice that's news rather than something wrong: the partner turned down revealing the words. */
export const keptPlaying = signal<string | null>(null);
/** This phone took back its own ask to reveal, so the ask going away isn't the partner's answer. */
let withdrewReveal = false;
/** True once something has taken long enough for the tiles being sent to show it. */
const slow = signal(false);
/**
 * True once something has taken long enough to say so. Buttons change their words, and the
 * ones that can't be used meanwhile turn gray, on this rather than on `busy`. Opening a game
 * over a phone connection often takes half a second, and that shouldn't flash them.
 */
export const longWait = signal(false);
/** Text for the polite live region. Set it to announce; it's read once. */
export const announcement = signal('');
export const busy = signal(false);
/**
 * A move still busy only because its tiles are turning straight. Nothing is being waited
 * on then, so there's nothing to say: not once the answer is already showing.
 */
const landing = signal(false);

effect(() => {
  if (!busy.value || landing.value) {
    slow.value = false;
    longWait.value = false;
    return;
  }
  const timers = [
    setTimeout(() => (slow.value = true), 300),
    setTimeout(() => (longWait.value = true), 1000),
  ];
  return () => {
    for (const timer of timers) clearTimeout(timer);
  };
});
// A word that's taking a while to check or send: its tiles are tapped along the row.
effect(() => (slow.value ? motion.tapAlong() : undefined));

/** True once a two-phone game has been without its connection long enough to say so. */
export const reconnecting = signal(false);
const lostTouch = computed(
  () => playMode.value === 'live' && !!liveView.value && connection.value !== 'open',
);
effect(() => {
  if (!lostTouch.value) {
    reconnecting.value = false;
    return;
  }
  const timer = setTimeout(() => {
    reconnecting.value = true;
    announce('Connection lost. Trying again…');
  }, 600);
  return () => {
    clearTimeout(timer);
  };
});

/** What the player looking at the screen may see of today's game. */
export const view = computed<PlayerView | null>(() => {
  if (playMode.value === 'live') return liveView.value;
  if (playMode.value === 'solo') return soloView.value;
  if (playMode.value === 'opening') return opening.value?.view ?? null;
  const g = game.value;
  return g ? viewFor(g, currentSeat(g), gaveUp.value) : null;
});

/** The day of the game the turn and results screens show. */
export const viewDate = computed<IsoDate>(() =>
  playMode.value === 'live' ? (roomDate.value ?? today.value) : localDate.value,
);

export const names = computed<Names>(() => {
  if (playMode.value === 'local') return localNames.value;
  if (playMode.value === 'solo') return { 1: 'your partner', 2: 'You' };
  if (playMode.value === 'opening') {
    const from = answering.value?.from;
    return from ? { 1: from, 2: 'You' } : { 1: 'You', 2: 'your friend' };
  }
  return liveTeam.value ? playerNames(liveTeam.value.names) : teamNames.value;
});
const playerNames = (known: TeamInfo['names'] | undefined): Names => ({
  1: known?.[1] ?? leaverName.value ?? DEFAULT_NAMES[1],
  2: known?.[2] ?? leaverName.value ?? DEFAULT_NAMES[2],
});
/** The two on the current team, whatever is being played. */
export const teamNames = computed<Names>(() => playerNames(team.value?.names));

/** On two phones, whether the game on screen is yesterday's, being finished today. */
export const finishingYesterday = computed(
  () =>
    playMode.value === 'live' &&
    !practicing.value &&
    (extraNumber.value === null || inviteGame.value) &&
    !!team.value &&
    roomDate.value === addDays(team.value.today, -1),
);

export const status = computed(() => view.value?.status ?? null);
export const over = computed(() => status.value === 'won' || (view.value?.gaveUp ?? false));
/** Whose screen this is: on one phone, whoever's turn it is. */
export const seat = computed<Seat>(() => {
  if (view.value) return view.value.seat;
  // Two phones, before the game connects: the team already says which seat is this one.
  return (playMode.value === 'live' ? team.value?.seat : undefined) ?? 1;
});
export const partner = computed<Seat>(() => partnerOf(seat.value));
/** Whether this player may move now. Always, on one phone. */
export const myTurn = computed(() => {
  const v = view.value;
  return v !== null && !over.value && currentSeat(v) === v.seat;
});
export const lastTurn = computed(() => view.value?.turns.at(-1) ?? null);
/** Whether today's one-phone game has ended. */
export const localOver = computed(() => {
  const g = game.value;
  return g !== null && (gameStatus(g) === 'won' || gaveUp.value);
});
/** Whether the partner has today's game open, on two phones. */
export const partnerOnline = computed(() => liveTeam.value?.online[partner.value] ?? false);
/** What the partner has down so far on their turn: how many letters, never which. */
export const partnerSpelling = signal<Pick<Spelling, 'kind' | 'count'> | null>(null);

/** Which screen the player sees: `screen`, or the step on one that has several. */
export const place = computed(() => {
  // Watching their guess is still the hint's screen, so the hint lands on the board there.
  // The round's own game, not `view`: its last screen stays up while the next game opens.
  if (screen.value === 'solo' && soloView.value)
    return soloWatching.value ? 'solo-hint' : `solo-${soloStep(soloView.value)}`;
  if (screen.value === 'turn' && guiding.value) return 'first-turn';
  // Guessing counts as the turn itself, so a guess lands on the board as it always does.
  if (screen.value === 'turn' && (turnStep.value === 'ask' || turnStep.value === 'hint'))
    return `turn-${turnStep.value}`;
  return screen.value;
});

/** Set while the results stay up for the next game to open. */
let nextGame: Promise<void> | null = null;
export const gameOpened = () => nextGame;

/**
 * From one game's results to the next: the start screen is behind them, for a
 * connection too slow to wait for, but a quick one goes straight to the game.
 */
function leaveResults(): void {
  if (screen.value !== 'results') return;
  screen.value = 'start';
  nextGame = new Promise((resolve) => {
    const open = () => {
      nextGame = null;
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(open, 600);
    const stop = effect(() => {
      if (screen.value !== 'start') queueMicrotask(open);
    });
  });
}

/** Announces `text` in the live region, even if it's the same as last time. */
export function announce(text: string): void {
  announcement.value = '';
  queueMicrotask(() => {
    announcement.value = text;
  });
}

function save(): void {
  const g = game.value;
  if (g) saveGame({ date: localDate.value, state: g, gaveUp: gaveUp.value });
}

/** From now on, the start screen opens on today's puzzle. */
function markPlayed(): void {
  if (played.value) return;
  played.value = true;
  savePlayed();
}

// Navigation.

/** Runs once on load: a join link opens its screen; otherwise, see if this phone has a team. */
export function init(): void {
  const key = api.practiceKeyInPath();
  const playFor = api.playLinkTeam();
  if (api.isJoinLink()) screen.value = 'join';
  else if (pageInPath()) {
    screen.value = pageInPath() ?? 'start';
    // Reloaded, the screen it was opened from is still behind it.
    if (stepsKept() > 0) pageFrom = 'start';
  } else if (key === null && playFor === null && location.pathname !== '/')
    screen.value = 'not-found';
  if (key !== null) {
    // Out of the address bar and history at once: the link is a secret.
    history.replaceState(null, '', '/');
    practiceKey.value = key;
    screen.value = 'practice-unlock';
  } else void checkPractice();
  if (playFor !== null) {
    // A partner's "come play" link, or a notification: straight into the game when this phone
    // is on the team.
    const query = new URLSearchParams(location.search);
    const day = query.get('day');
    const extra = Number(query.get('extra'));
    history.replaceState(null, '', '/');
    openingLink.value = true;
    // On a connection this slow, the start screen is more use than waiting.
    setTimeout(() => (openingLink.value = false), 6000);
    void checkTeam().then(async () => {
      const t = playFor ? teams.value?.find((x) => x.id === playFor) : savedTeam.value;
      if (t && partnerJoined(t) && screen.value === 'start') {
        if (extra > 0) openExtra(t, extra);
        else await playTogether(t.id, day);
      } else if (playFor && !t && teamsChecked) {
        // Practice games aren't among the teams, and wait on their own screen.
        await checkPractice();
        const practicing = practice.value?.games.some((x) => x.id === playFor);
        if (!practicing && screen.value === 'start') screen.value = 'not-here';
      }
      // Entering the room: done once it opens, or says it can't.
      const stop = effect(() => {
        if (busy.value) return;
        openingLink.value = false;
        queueMicrotask(() => {
          stop();
        });
      });
    });
  } else void checkTeam();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    refreshGames();
    void closeNotices();
    void rollOver();
    // A link shown there may have been used while this was away.
    if (screen.value === 'team-settings') void checkTeam();
    // The partner may have moved while this was in the background.
    if (screen.value !== 'start') return;
    void loadToday();
    // Or started an extra game.
    void checkTeam();
  });
  void closeNotices();
  atEachMidnight(() => void rollOver());
  // The app says where the page is scrolled to, so the browser doesn't move it first.
  history.scrollRestoration = 'manual';
}

/** Whether the join screen was opened by a link, so there's nothing of the app's behind it. */
let joinedByLink = api.isJoinLink();
/**
 * The steps back from an invite. One that has just been sent keeps the two of spelling its hint,
 * so the history isn't touched while the share sheet is up.
 */
let inviteSteps = 1;

/** How many times Back can be taken from a screen before the start screen, or a link's, is left. */
function stepsBack(from: Screen): number {
  switch (from) {
    case 'start':
    case 'not-found':
    case 'not-here':
    case 'practice-unlock':
      return 0;
    case 'about':
    case 'privacy':
      return pageFrom === null ? 0 : 1 + stepsBack(pageFrom);
    case 'stats':
      return 1 + stepsBack(statsFrom);
    case 'past-game':
      return 1 + stepsBack('games');
    case 'join':
      return joinedByLink ? 0 : 1;
    case 'invited-turn':
      return 1 + stepsBack('join');
    case 'sign-hint':
      return 1 + stepsBack('invited-turn');
    case 'send-hint':
      return 2;
    case 'team':
      return opening.value ? 2 : 1;
    case 'invite':
      return inviteSteps;
    case 'turn':
      return turnStep.value === 'hint' || turnStep.value === 'guess' ? 2 : 1;
    default:
      return 1;
  }
}

/** Where the player is, for the browser's history (see `lib/history.ts`). */
export function placeInHistory(): Place {
  const at = screen.value;
  // These keep the address they were opened with, so a reload opens them again.
  const keeps =
    stepsBack(at) === 0
      ? at !== 'start' && at !== 'about' && at !== 'privacy'
      : at === 'join' || at === 'invited-turn' || at === 'sign-hint';
  return {
    steps: stepsBack(at),
    address: at === 'about' || at === 'privacy' ? `/${at}` : keeps ? null : '/',
  };
}

/** Back on a screen without an arrow. */
export function leaveScreen(): void {
  if (screen.value === 'win') finishWin();
  else goToStart();
}

/** The browser went forward to About or Privacy again. */
export function reopenPage(): void {
  const page = pageInPath();
  if (page) showPage(page);
}

// About and Privacy. They have their own addresses, but moving to one inside the app doesn't
// load a new page.

export type Page = 'about' | 'privacy';

/** The screen Back returns to from one of those pages. Null if a link opened it. */
let pageFrom: Screen | null = null;

function pageInPath(): Page | null {
  const found = /^\/(about|privacy)\/?$/.exec(location.pathname);
  return found ? (found[1] as Page) : null;
}

/** The screen that's showing, or the one waiting under About or Privacy. */
function shownUnderPage(): Screen {
  return screen.value === 'about' || screen.value === 'privacy'
    ? (pageFrom ?? 'start')
    : screen.value;
}

export function showPage(page: Page): void {
  pageFrom = shownUnderPage();
  notice.value = null;
  // A link in a sheet leaves the sheet behind.
  sheet.value = null;
  screen.value = page;
}

export function closePage(): void {
  const under = shownUnderPage();
  if (under === 'start') goToStart();
  else screen.value = under;
}

export function goToStart(): void {
  notice.value = null;
  joinedByLink = false;
  inviteSteps = 1;
  if (withBot.value) leaveRoom();
  if (playMode.value === 'solo') {
    playMode.value = 'local';
    soloGame.value = null;
    soloWatching.value = false;
    partnerSpelling.value = null;
  }
  if (playMode.value === 'opening') {
    playMode.value = 'local';
    dropOpening();
  }
  screen.value = 'start';
  void rollOver();
}

/**
 * Leaves a game partway for the start screen. The game keeps, and so does a
 * hint or guess being tried out on two phones. This phone also leaves the room,
 * so the partner isn't told it's still looking and can be the one to notify it.
 * A move on its way lands first, or it could be lost, or bring the game back up
 * over the start screen. If it wins the game, that's worth staying for.
 */
export function leaveGame(): void {
  if (busy.value) {
    leaving?.();
    const stop = effect(() => {
      if (busy.value) return;
      queueMicrotask(() => {
        if (leaving !== stop) return;
        // Two phones: the tiles have straightened, and now it's being sent.
        if (busy.value) return;
        stop();
        leaving = null;
        if (screen.value === 'turn' || screen.value === 'handoff') leaveGame();
      });
    });
    leaving = stop;
    return;
  }
  leaveRoom();
  goToStart();
}

/** Calls off leaving, while a move is waited for. */
let leaving: (() => void) | null = null;

/** Calls `run` just after each local midnight while the page is open. */
function atEachMidnight(run: () => void): void {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  setTimeout(() => {
    run();
    atEachMidnight(run);
  }, next.getTime() - now.getTime());
}

/** Screens that show one day's game. Midnight never pulls a game out from under them. */
const GAME_SCREENS: ReadonlySet<Screen> = new Set(['handoff', 'turn', 'win', 'results']);

/** Whether a game is on screen, or waiting under About, Privacy or its stats for Back. */
function gameShowing(): boolean {
  const at = shownUnderPage();
  return GAME_SCREENS.has(at === 'stats' ? statsFrom : at);
}

/**
 * Moves to a new day's puzzle once the date has changed. A game on screen
 * when midnight passes stays until it's left, so it can be finished;
 * everything else (the start screen, a saved game nobody has open, a room
 * waiting for a partner) moves to today.
 */
export async function rollOver(): Promise<void> {
  if (today.value !== localToday()) {
    // Yesterday's words don't belong under today's date, even for a moment.
    batch(() => {
      today.value = localToday();
      todayViews.value = new Map();
      extraViews.value = new Map();
      dailies.value = new Map();
      yesterdayGames.value = new Map();
      justJoined.value = null;
    });
  }
  if (gameShowing()) return;

  if (localDate.value !== today.value) {
    localDate.value = today.value;
    const saved = loadGame(today.value);
    game.value = saved?.state ?? null;
    gaveUp.value = saved?.gaveUp ?? false;
  }

  // Two phones: the team's day, in its own time zone, is the server's to say.
  if (!socket || roomDate.value === null) return;
  const t = await checkTeam();
  if (!t || (extraNumber.value === null && t.today === roomDate.value) || gameShowing()) return;
  const waiting = screen.value === 'invite';
  leaveRoom();
  if (waiting && t.hasPuzzle) enterCurrent(t);
}

/** Opens the one-phone game. */
export function play(): void {
  leaveRoom();
  playMode.value = 'local';
  notice.value = null;
  if (!game.value) screen.value = 'setup';
  else if (localOver.value) screen.value = 'results';
  else screen.value = 'handoff';
}

/** Opens today's one-phone game, from an older one that was on screen at midnight. */
export function playToday(): void {
  goToStart();
  play();
}

function setGuide(teamId: string | null): void {
  if (guidedTeam.value === teamId) return;
  guidedTeam.value = teamId;
  saveGuide(teamId);
}

function learnTurn(): void {
  if (!newToTurns.value) return;
  learned.value = [...learned.value, learner()];
  saveLearned(learned.value);
}

/** Fresh slate for a turn: empty drafts, keys on whichever word can take a move. */
function resetTurn(): void {
  draft.value = [];
  guessDraft.value = '';
  notice.value = null;
  mode.value = canHint() ? 'hint' : 'guess';
  chosen.value = null;
  askedAgain.value = false;
}

/** On the guided second turn: gives another hint, or guesses. */
export function chooseMove(move: 'hint' | 'guess'): void {
  batch(() => {
    chosen.value = move;
    mode.value = move;
    notice.value = null;
  });
}

/** Back to the question, to choose again. Letters already down stay where they are. */
export function backToChoice(): void {
  batch(() => {
    chosen.value = null;
    askedAgain.value = true;
    notice.value = null;
  });
}

// The solo round.

export function startSolo(): void {
  leaveRoom();
  soloGame.value = startSoloGame();
  playMode.value = 'solo';
  soloWatching.value = false;
  friendJoined.value = null;
  resetTurn();
  mode.value = 'guess';
  screen.value = 'solo';
  watchForFriend();
}

/** The connection to the game a friend was invited to, while the solo round is played. */
let friendWatch: RoomSocket | null = null;

/**
 * With an invite out, hears about the friend joining during the solo round. That never
 * interrupts it: its last screen leads to their game. This listens apart from `socket`, because
 * the board on screen is the round's.
 */
function watchForFriend(): void {
  stopWatching();
  const t = team.value;
  if (!t?.hint || partnerJoined(t)) return;
  const extra = leadingExtra(t);
  friendWatch = openRoom({
    team: t.id,
    room: () => (extra === null ? { date: t.today } : { extra }),
    onMessage: (message) => {
      if (message.type === 'view' && bothSeated(message.team)) {
        stopWatching();
        keepTeam({ ...inviteUsed(t), names: message.team.names });
        friendIsHere(message.team);
        // Whose turn it is, for a phone with more than one partner.
        void checkTeam();
      } else if (message.type === 'game-moved') {
        // They were partners already, so the game is on the team they had.
        stopWatching();
        void checkTeam().then(() => {
          const known = teams.value?.find((x) => x.id === message.team);
          if (!known || playMode.value !== 'solo') return;
          team.value = known;
          friendIsHere(known);
        });
      } else if (message.type === 'seat-moved') {
        stopWatching();
        void checkTeam();
      }
    },
    // Only listening, so there's nothing to say about the connection. It keeps trying.
    onStatus: () => undefined,
    onTurnedAway: () => undefined,
  });
}

function friendIsHere(known: Pick<TeamView, 'names'>): void {
  const t = team.value;
  if (!t) return;
  friendJoined.value = known.names[partnerOf(t.seat)];
  noteJoined(t, known);
}

function stopWatching(): void {
  friendWatch?.close();
  friendWatch = null;
}

// However the round is left.
effect(() => {
  if (playMode.value !== 'solo') stopWatching();
});

/** Stuck on the guess: shows the word and moves on to the hint. */
export function showWord(): void {
  const g = soloGame.value;
  if (g) soloMoved(showSoloWord(g));
}

function soloMoved(next: GameState): void {
  soloGame.value = withTurnFor(next, YOU);
  draft.value = [];
  guessDraft.value = '';
  notice.value = null;
  mode.value = soloStep(next) === 'guess' ? 'guess' : 'hint';
}

/** A look at the hint first, then their letters go down one by one, with a think partway. */
const LOOK_MS = 1100;
const LETTER_MS = 240;
const THINK_MS = 750;
/** All down, before they play it, and then the solved word, before the celebration. */
const SURE_MS = 550;
const SOLVED_MS = 900;

/**
 * The partner's turn, played out as it looks on two phones: blank blocks go down
 * under their word, then turn over into it. `won` is the game once they have.
 */
async function watchSoloGuess(won: GameState): Promise<void> {
  const hinted = soloGame.value;
  // Back leaves the round, and a new one starts with another game.
  const wait = async (ms: number) => {
    await new Promise((done) => setTimeout(done, ms));
    return screen.value === 'solo' && soloGame.value === hinted;
  };
  const { length } = secretFor(won.puzzle, partnerOf(YOU)).word;
  for (let count = 1; count <= length; count++) {
    const pause = count === 1 ? LOOK_MS : count === 4 ? THINK_MS : LETTER_MS;
    if (!(await wait(pause))) return;
    motion.noteBoard(false);
    partnerSpelling.value = { kind: 'guess', count };
  }
  if (!(await wait(SURE_MS))) return;
  motion.noteBoard(false);
  batch(() => {
    partnerSpelling.value = null;
    soloGame.value = won;
  });
  await new Promise((done) => setTimeout(done, SOLVED_MS));
  if (screen.value !== 'solo' || soloGame.value !== won) return;
  batch(() => {
    soloWatching.value = false;
    celebrate();
  });
}

// One phone.

export async function startGame(chosen: Names): Promise<void> {
  const clean: Names = {
    1: chosen[1].trim() || DEFAULT_NAMES[1],
    2: chosen[2].trim() || DEFAULT_NAMES[2],
  };
  localNames.value = clean;
  saveNames(clean);
  busy.value = true;
  notice.value = null;
  try {
    localDate.value = today.value;
    const puzzle = await api.fetchPuzzle(localDate.value);
    game.value = newGame(puzzle, { firstSeat: firstSeatOn(today.value), maxTurns: MAX_TURNS });
    gaveUp.value = false;
    save();
    markPlayed();
    screen.value = 'handoff';
  } catch (error) {
    notice.value = `Couldn’t load the daily. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** The next player has the phone: show their turn. */
export function beginTurn(): void {
  resetTurn();
  screen.value = 'turn';
  const turn = lastTurn.value;
  announce(
    turn ? `${describeTurn(turn, names.value)} Your turn.` : 'Your turn. The board is empty.',
  );
}

/**
 * Ends the game and shows both words. On two phones it ends it for both, so
 * it's an ask the partner has to agree to, or agreeing to the partner's ask.
 */
export function giveUp(): void {
  if (playMode.value === 'live') {
    if (!socket?.send({ type: 'reveal' })) refuse('offline');
    return;
  }
  gaveUp.value = true;
  save();
  screen.value = 'results';
}

/** Withdraws this player's ask to reveal, or turns down the partner's. */
export function keepPlaying(): void {
  const own = revealAsk.value === seat.value;
  if (!socket?.send({ type: 'keep-playing' })) refuse('offline');
  else if (own) withdrewReveal = true;
}

/** Throws away today's one-phone game, for playing it again while testing. */
export function restart(): void {
  clearGame(localDate.value);
  localDate.value = today.value;
  game.value = null;
  gaveUp.value = false;
  screen.value = 'setup';
}

// Two phones: the team.

/** Fetches the team's lifetime stats, keeping the last ones on screen until the new ones land. */
export async function loadStats(): Promise<void> {
  const t = team.value;
  // Practice games are kept out of stats.
  if (!t || t.practice) return;
  if (stats.value === null) stats.value = undefined;
  try {
    const fresh = await api.fetchStats(t.id);
    saveStats(t.id, fresh);
    if (team.value?.id === t.id) stats.value = fresh;
  } catch {
    if (team.value?.id === t.id) stats.value ??= null;
  }
}

/** Picks who the start screen's Play button plays with. */
export function pickHomeTeam(teamId: string): void {
  batch(() => {
    pickedId.value = teamId;
    // The last partner's trouble isn't this one's. The start screen asks for their game.
    todayFailed.value = false;
  });
}

/** Fetches where a team's game stands today, for the start screen. Quiet when offline. */
export async function loadToday(teamId: string | undefined = homeTeam.value?.id): Promise<void> {
  if (!teamId || teamId === BOT_ID) return;
  todayFailed.value = false;
  try {
    const { view, daily, yesterday, extra } = await api.fetchToday(teamId);
    batch(() => {
      todayViews.value = new Map(todayViews.value).set(teamId, view);
      dailies.value = new Map(dailies.value).set(teamId, daily);
      yesterdayGames.value = new Map(yesterdayGames.value).set(teamId, yesterday);
      extraViews.value = new Map(extraViews.value).set(teamId, extra);
    });
  } catch {
    // The card shows what it last knew, or no progress.
    todayFailed.value = true;
  }
}

/** Opens the stats screen, for one team (by default the one being played). */
export function openStats(teamId?: string): void {
  if (teamId !== undefined && teamId !== team.value?.id) {
    selectTeam(teamId);
    stats.value = undefined;
  }
  // Last time's numbers, if there are any, until the new ones land.
  if (team.value) stats.value ??= loadSavedStats(team.value.id);
  statsFrom = screen.value;
  notice.value = null;
  screen.value = 'stats';
  void loadStats();
}

export function closeStats(): void {
  screen.value = statsFrom;
}

/** Opens the list of games finished with one team's partner. */
export function openGames(teamId: string): void {
  selectTeam(teamId);
  if (team.value) stats.value ??= loadSavedStats(team.value.id);
  // The list as it was last time, unless a game is known to be missing from the top of it:
  // then it's worth the wait, so nothing moves down when that comes.
  const saved = loadSavedGames(teamId);
  const has = (id: string) => saved?.games.some((g) => g.id === id);
  const finished = justFinished.get(teamId);
  const missing =
    (finished !== undefined && !has(finished)) ||
    (isOver(todayViews.value.get(teamId)) && !has(today.value));
  pastGames.value = missing ? undefined : saved;
  notice.value = null;
  screen.value = 'games';
  void loadStats();
  void loadGames();
}

/**
 * Fetches the newest of the team's finished games. Any that are showing stay until the
 * answer is in, and stay for good if there isn't one.
 */
export async function loadGames(): Promise<void> {
  const id = team.value?.id;
  if (id === undefined) return;
  pastGames.value ??= undefined;
  const saved = loadSavedGames(id);
  try {
    const fresh = await api.fetchGames(id, { held: pastGames.value?.games ?? saved?.games ?? [] });
    saveGames(id, fresh);
    justFinished.delete(id);
    if (team.value?.id !== id) return;
    const shown = pastGames.value;
    pastGames.value = shown ? withNewest(shown, fresh) : fresh;
  } catch (error) {
    if (team.value?.id !== id || pastGames.value) return;
    gamesTrouble.value = whatNext(error);
    pastGames.value = saved ?? null;
  }
}

/**
 * The phone is back with the list up, or a screen opened from it: a game may
 * have finished meanwhile.
 */
function refreshGames(): void {
  const at = screen.value;
  const listOpen =
    at === 'games' || at === 'past-game' || (at === 'stats' && statsFrom === 'games');
  const id = team.value?.id;
  // Not loaded yet means a load is already on its way.
  if (!listOpen || id === undefined || pastGames.value === undefined) return;
  // The numbers above the list, and the button that starts the next game.
  void loadStats();
  void loadToday(id);
  void checkTeam();
  void loadGames();
}

/** The list with its newest page fetched again. Older games already asked for stay on the end. */
function withNewest(shown: PastGames, fresh: PastGames): PastGames {
  const last = fresh.games.at(-1)?.id;
  const overlap = shown.games.findIndex((g) => g.id === last);
  // Nothing in common, or nothing past what's fresh: the new page is the list.
  if (overlap < 0 || overlap === shown.games.length - 1) return fresh;
  return { games: [...fresh.games, ...shown.games.slice(overlap + 1)], more: shown.more };
}

/** Adds the next of the team's older games to the list. */
export async function loadOlderGames(): Promise<void> {
  const id = team.value?.id;
  const shown = pastGames.value;
  if (id === undefined || !shown?.more || busy.value) return;
  busy.value = true;
  notice.value = null;
  try {
    const older = await api.fetchGames(id, { after: shown.more });
    // The list may have taken in a new game meanwhile. Unless it no longer ends where it did.
    const now = pastGames.value;
    if (team.value?.id === id && now?.more === shown.more) {
      pastGames.value = { games: [...now.games, ...older.games], more: older.more };
    }
  } catch (error) {
    if (team.value?.id === id && pastGames.value?.more === shown.more) {
      notice.value = `Couldn’t load older games. ${whatNext(error)}`;
    }
  } finally {
    busy.value = false;
  }
}

export function openPastGame(played: PastGame): void {
  notice.value = null;
  pastGame.value = played;
  screen.value = 'past-game';
}

export function closePastGame(): void {
  screen.value = 'games';
}

/**
 * Finds out which teams this phone is on, keeping the one being played (or
 * the saved partner's) as the current team. Quietly leaves it unknown when offline.
 */
export async function checkTeam(): Promise<TeamInfo | null | undefined> {
  try {
    const all = await api.fetchTeams();
    keepTeams(all);
  } catch {
    // Offline: the start screen still offers two phones, and asks again when tapped.
    teamsFailed.value = true;
    // Last time's teams are fine to look at, but too old to play on.
    if (!teamsChecked) return undefined;
  }
  return team.value;
}

/** Takes the server's list of teams, keeping the current one if it's still there. */
function keepTeams(all: readonly TeamInfo[]): void {
  teamsChecked = true;
  teams.value = all;
  if (all.length > 0) markPlayed();
  // A practice game being played isn't among the teams, nor is one with the bot. It stays the
  // current one.
  const current = team.value;
  team.value =
    current && (current.practice || isBot(current))
      ? current
      : (all.find((t) => t.id === current?.id) ?? all[0] ?? null);
}

/** The start screen's Try again, when it couldn't find out who this phone plays with. */
export function retryTeams(): void {
  teamsFailed.value = false;
  void checkTeam();
}

/** Makes one of this phone's teams the current one. */
function selectTeam(teamId: string): void {
  const t =
    teams.value?.find((x) => x.id === teamId) ?? practice.value?.games.find((x) => x.id === teamId);
  if (!t || t.id === team.value?.id) return;
  if (team.value) leaveRoom();
  team.value = t;
  stats.value = undefined;
}

/** Puts a fresh copy of a team in place, as the current team; a new one goes at the end. */
function keepTeam(t: TeamInfo): void {
  if (isBot(t)) {
    team.value = t;
    return;
  }
  if (t.practice) {
    // Practice games are listed apart, newest first, and never among the teams.
    const p = practice.value ?? { unlocked: false, games: [] };
    const others = p.games.filter((g) => g.id !== t.id);
    const known = p.games.some((g) => g.id === t.id);
    practice.value = {
      ...p,
      games: known ? p.games.map((g) => (g.id === t.id ? t : g)) : [t, ...others],
    };
    team.value = t;
    return;
  }
  const all = teams.value ?? [];
  const known = all.some((x) => x.id === t.id);
  teams.value = known ? all.map((x) => (x.id === t.id ? t : x)) : [...all, t];
  team.value = t;
  markPlayed();
  // The server only says whose turn it is once there's a second partner, so ask about the first.
  if (!known && all.length === 1) void checkTeam();
}

/** Starts a team with someone new. The saved partner, and any other team, stays. */
export async function playWithSomeoneNew(): Promise<void> {
  notice.value = null;
  await startWithHint();
}

/** Starts a game with a friend on its first hint, which goes out with the invite. */
async function startWithHint(why: string | null = null): Promise<void> {
  busy.value = true;
  try {
    const fresh = await api.fetchOpening();
    leaveRoom();
    team.value = null;
    soloGame.value = null;
    openingHint.value = null;
    opening.value = fresh;
    playMode.value = 'opening';
    resetTurn();
    notice.value = why;
    screen.value = 'first-hint';
  } catch (error) {
    notice.value =
      error instanceof api.ApiError && error.status === 404
        ? 'The daily isn’t ready yet.'
        : `Couldn’t start a game. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** Whether a join link is this phone's introduction to the game: it has never played, on any team. */
export const newHere = () => !played.value && !practice.value?.games.length;

/** An invited friend plays before they join: opens the turn waiting behind the link. */
export async function answerInvite(code: string, from: string): Promise<void> {
  busy.value = true;
  notice.value = null;
  try {
    // Back from the opening screen: the letters are still on the rack.
    const again = answering.value?.code === code && opening.value !== null;
    if (!again) {
      const fresh = await api.fetchInvitedTurn(code);
      leaveRoom();
      batch(() => {
        openingHint.value = null;
        opening.value = fresh;
        answering.value = { code, from };
        playMode.value = 'opening';
      });
      resetTurn();
    }
    screen.value = 'invited-turn';
  } catch (error) {
    if (linkGone(error)) inviteClosed(code);
    else notice.value = `Couldn’t open the game. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** Back from the first turn, to the hint they were sent. */
export function backToInvite(): void {
  notice.value = null;
  screen.value = 'join';
}

const TOO_MANY_TRIES = 'Too many tries. Wait a few minutes, then try again.';
/** An invite that closed, or whose words this player has now seen, while it was on screen. */
export const closedInvite = signal<string | null>(null);

/** Asks again what became of the invite, and shows that: usually that someone else got there first. */
function inviteClosed(code: string): void {
  notice.value = null;
  batch(() => {
    dropOpening();
    closedInvite.value = code;
    screen.value = 'join';
  });
}

const linkGone = (error: unknown) =>
  error instanceof api.ApiError && (error.status === 404 || error.status === 410);

/**
 * Joins with a name and the hint they spelled, which the server plays as they
 * join. It's kept as a draft too, so if it wasn't played, their turn opens
 * with the letters still on the rack.
 */
export async function sendAnswer(name: string): Promise<void> {
  const invite = answering.value;
  const from = opening.value;
  const hint = openingHint.value;
  if (!invite || !from || !hint || busy.value) return;
  const kept = draft.value;
  const joinedAs = (t: TeamInfo) => {
    // By its number there: the two of them may have been on a team already.
    const n = leadingExtra(t);
    const game = n === null ? from.puzzle : `extra-${n}`;
    saveDraft(t.id, { game, hint: kept, guess: '' });
    answer = { team: t.id, game, word: hint.word };
    answering.value = null;
    opening.value = null;
  };
  await join(invite.code, name, false, joinedAs, hint.word);
}

/**
 * Joining usually played their answer, and then there's only the draft to clear. If it didn't,
 * this plays it, if this is its game and it's their turn.
 */
function playAnswer(): boolean {
  const a = answer;
  answer = null;
  const v = view.value;
  if (!a || !v || a.team !== team.value?.id || a.game !== roomKey.value) return false;
  if (v.turns.some((t) => t.seat === v.seat)) {
    saveDraft(a.team, { game: a.game, hint: [], guess: '' });
    return false;
  }
  if (!myTurn.value) return false;
  sendMove({ kind: 'hint', word: a.word });
  return moveInFlight;
}

function dropOpening(): void {
  opening.value = null;
  answering.value = null;
  openingHint.value = null;
  draft.value = [];
}

/** The hint for these words went out already, from another tab. */
const NEW_WORDS = 'There are new words now. Spell a new hint.';

/** Plays the first hint. The server checks it by the game's own rules; nothing is sent yet. */
async function playFirstHint(word: string): Promise<void> {
  busy.value = true;
  notice.value = null;
  try {
    const code = answering.value?.code;
    const played = await (code ? api.tryInvitedTurn(code, word) : api.tryOpening(word));
    if ('refused' in played) {
      refuse(played.refused, played.detail);
      return;
    }
    if (played.puzzle !== opening.value?.puzzle) {
      await startWithHint(NEW_WORDS);
      return;
    }
    const turn = played.view.turns.at(-1);
    if (turn?.kind !== 'hint') return;
    await motion.straighten();
    openingHint.value = turn;
    screen.value = code ? 'sign-hint' : 'send-hint';
  } catch (error) {
    if (answering.value && linkGone(error)) inviteClosed(answering.value.code);
    else if (error instanceof api.ApiError && !error.full) refuse('bad-message');
    else refuse('network');
  } finally {
    busy.value = false;
  }
}

/** Your teams, asked for afresh: a link to a new phone may have been used since. */
export function showTeams(): void {
  notice.value = null;
  screen.value = 'team-settings';
  void checkTeam();
}

/** Back from sending, to change the hint. Its letters are still on the rack. */
export function backToHint(): void {
  notice.value = null;
  screen.value = answering.value ? 'invited-turn' : 'first-hint';
}

/** For someone in a hurry: invites a friend without a hint. */
export function justSendLink(): void {
  notice.value = null;
  screen.value = 'team';
}

/** Back from just sending a link. */
export function leaveTeamStart(): void {
  if (opening.value) backToHint();
  else goToStart();
}

/** The join link that was last shared or copied from here. */
const sentLink = signal<{ invite: string; how: 'shared' | 'copied' } | null>(null);
/** How this team's open invite last left here, or null if it hasn't yet. */
export const inviteSent = computed(() =>
  team.value?.invite && team.value.invite === sentLink.value?.invite ? sentLink.value.how : null,
);

/** Starts the team with the hint waiting in its game, then sends the invite or copies its link. */
export async function sendHint(name: string, by: 'invite' | 'link' = 'invite'): Promise<void> {
  const hint = openingHint.value;
  const from = opening.value;
  if (!hint || !from || busy.value) return;
  busy.value = true;
  notice.value = null;
  try {
    const t = await api.startTeam(name.trim(), { puzzle: from.puzzle, word: hint.word });
    leaveRoom();
    dropOpening();
    keepTeam(t);
    inviteSteps = 2;
    enterCurrent(t);
  } catch (error) {
    if (error instanceof api.ApiError && error.status === 410) await startWithHint(NEW_WORDS);
    else notice.value = `Couldn’t send it. ${whatNext(error)}`;
    return;
  } finally {
    busy.value = false;
  }
  await (by === 'link' ? copyLink() : sendAgain());
}

/** Shares the open invite, or copies it where there's no share sheet. */
export async function sendAgain(): Promise<void> {
  const t = team.value;
  if (!t?.invite || !(await sendInvite(t))) return;
  notice.value = null;
  sentLink.value = { invite: t.invite, how: canShare() ? 'shared' : 'copied' };
  announce(canShare() ? 'Invite sent.' : 'Invite copied.');
  // Copied, it hasn't gone anywhere yet.
  if (canShare()) void motion.sendOff();
}

/** Copies just the open invite's link, to paste anywhere. */
export async function copyLink(): Promise<void> {
  const t = team.value;
  if (!t?.invite) return;
  if (!(await copyInviteLink(t))) {
    // Some browsers only copy straight after a tap, and starting the team came in between.
    notice.value = 'Couldn’t copy the link. Try again.';
    return;
  }
  notice.value = null;
  sentLink.value = { invite: t.invite, how: 'copied' };
  announce('Link copied.');
}

/**
 * Opens the two-phone game for one team (the saved partner's, unless told
 * otherwise): starting a team, inviting, or straight into the game that's
 * next. Given a date as `day`, it opens that day's: today's, whatever else is
 * going, or yesterday's, to finish it.
 */
export async function playTogether(teamId?: string, day: string | null = null): Promise<void> {
  notice.value = null;
  if (teamId === BOT_ID) {
    await playBot();
    return;
  }
  const wanted = teamId ?? team.value?.id ?? savedTeam.value?.id;
  // The one this phone knows is going opens by its number, as in `playExtra`.
  const known = teams.value?.find((t) => t.id === wanted);
  const going = teamsChecked && day === null ? leadingExtra(known) : null;
  if (known && going !== null && partnerJoined(known)) {
    openExtra(known, going);
    return;
  }
  if (wanted !== undefined) selectTeam(wanted);
  // Ask afresh: the team's day may have turned over since the page opened.
  busy.value = true;
  const t = await checkTeam();
  // Together, so what comes next picks up the wait without the button coming back up.
  batch(() => {
    busy.value = false;
    openTeam(t, day);
  });
}

function openTeam(t: TeamInfo | null | undefined, day: string | null): void {
  if (t === undefined) {
    notice.value = unlessFull('Couldn’t reach 2 Down. Check your connection and try again.');
    return;
  }
  if (!t) {
    void startWithHint();
    return;
  }
  if (day !== null && day === addDays(t.today, -1) && partnerJoined(t)) {
    enterRoom(t, day);
    return;
  }
  if (!t.hasPuzzle) {
    notice.value = 'The daily isn’t ready yet.';
    return;
  }
  if (day === t.today) enterRoom(t);
  else enterCurrent(t);
}

/**
 * The extra game that comes before the day's: the one an invite opened with,
 * whether it's waiting for a friend or was opened today, or one that was
 * started today. Null if the day's is next.
 */
export const leadingExtra = (t: TeamInfo | null | undefined): number | null =>
  t?.extra?.today ? t.extra.open : null;

/** Opens the game this team plays next. */
function enterCurrent(t: TeamInfo): void {
  enterRoom(t, t.today, leadingExtra(t));
}

/** Opens the game behind a link this phone has joined with already. */
export async function openJoined(teamId: string): Promise<void> {
  joinCode.value = null;
  history.replaceState(history.state, '', '/');
  await checkTeam();
  screen.value = 'start';
  await playTogether(teamId);
}

export async function createTeam(name: string): Promise<void> {
  busy.value = true;
  notice.value = null;
  try {
    const t = await api.startTeam(name.trim());
    leaveRoom();
    dropOpening();
    keepTeam(t);
    enterRoom(t);
  } catch (error) {
    notice.value = `Couldn’t start a team. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** A fresh join link for the partner's seat: for a link that expired, or a new phone. */
export async function makeInvite(teamId = team.value?.id): Promise<void> {
  if (!teamId) return;
  busy.value = true;
  notice.value = null;
  try {
    keepTeam(await api.newInvite(teamId));
  } catch (error) {
    notice.value = `Couldn’t make a new link. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** A fresh four-letter code for the partner to type, when the last one ran out. */
export async function makeShortCode(): Promise<void> {
  const teamId = team.value?.id;
  if (!teamId) return;
  busy.value = true;
  notice.value = null;
  try {
    keepTeam(await api.newShortCode(teamId));
  } catch (error) {
    notice.value = `Couldn’t make a code. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** Brings the teams in the browser into the Home Screen app, and shows the first new one. */
async function bringTeams(code: string): Promise<void> {
  busy.value = true;
  notice.value = null;
  try {
    const brought = await api.bringTeams(code);
    if (brought === 'wait') {
      notice.value = TOO_MANY_TRIES;
    } else if (brought === 'unknown') {
      notice.value = 'That code doesn’t match. Check it in your browser, or get a new one there.';
    } else if (brought === 'full') {
      notice.value = 'That’s more teams than the app can hold. Leave one, then try again.';
    } else if (brought.added.length === 0) {
      notice.value = 'All your teams are here already.';
    } else {
      keepTeams(brought.teams);
      // These don't say whose turn it is.
      void checkTeam();
      // The browser's scores in Down to one are this phone's too now.
      forgetEmptySolo();
      goToStart();
      pickHomeTeam(brought.added[0] ?? '');
      announce(brought.added.length === 1 ? 'Your team is here.' : 'Your teams are here.');
    }
  } catch (error) {
    notice.value = `Couldn’t bring your teams. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/**
 * Opens the join screen for the link a typed four-letter code stands for. In
 * the Home Screen app, a longer code is one from the browser, for its teams.
 */
export async function enterShortCode(raw: string): Promise<void> {
  const code = raw.trim().toUpperCase();
  if (inHomeScreenApp() && code.length > 4) {
    await bringTeams(code);
    return;
  }
  busy.value = true;
  notice.value = null;
  try {
    const found = /^[A-Z]{4}$/.test(code) ? await api.lookUpShortCode(code) : 'unknown';
    if (found === 'wait') {
      notice.value = TOO_MANY_TRIES;
    } else if (found === 'unknown') {
      notice.value = 'That code doesn’t match. Check it on your partner’s phone.';
    } else {
      joinCode.value = found.invite;
      screen.value = 'join';
    }
  } catch (error) {
    notice.value = `Couldn’t check the code. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** Leaves a team, which deletes what it knows about this player. The partner can bring them back. */
export async function leave(teamId: string): Promise<void> {
  busy.value = true;
  try {
    await api.leaveTeam(teamId);
    forgetTeam(teamId);
    if (guidedTeam.value === teamId) setGuide(null);
    if (team.value?.id === teamId) {
      leaveRoom();
      stats.value = undefined;
      playMode.value = 'local';
    }
    teams.value = (teams.value ?? []).filter((t) => t.id !== teamId);
    if (team.value?.id === teamId) team.value = teams.value[0] ?? null;
    // Still on another team: stay on the teams screen to see what's left.
    if (teams.value.length === 0) screen.value = 'start';
  } catch (error) {
    notice.value = `Couldn’t leave the team. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/**
 * Takes the seat a join link holds. `returning` is a player coming back to
 * their own seat, on a new phone say, who needs no introduction. `joinedAs`
 * hears about the team before its game opens. `hint` is their answer to the
 * one in the invite.
 */
export async function join(
  code: string,
  name: string,
  returning: boolean,
  joinedAs?: (t: TeamInfo) => void,
  hint?: string,
): Promise<boolean> {
  busy.value = true;
  notice.value = null;
  try {
    const joined = await api.joinTeam(code, name.trim(), hint);
    if (!joined) {
      inviteClosed(code);
      busy.value = false;
      return false;
    }
    const guide = !returning && newHere();
    leaveRoom();
    if (guide) setGuide(joined.id);
    joinedAs?.(joined);
    // A seat taken again starts with nowhere to notify, even on a team this phone had.
    forgetPushSent();
    keepTeam(joined);
    joinCode.value = null;
    history.replaceState(history.state, '', '/');
    // Read from the team joined: `names` doesn't have it until the game opens.
    announce(`You joined ${joined.names[partnerOf(joined.seat)] ?? 'your partner'}.`);
    // Stays busy until the game opens.
    enterCurrent(joined);
    return true;
  } catch (error) {
    notice.value = `Couldn’t join. ${whatNext(error)}`;
    busy.value = false;
    return false;
  }
}

/** From the results of a game whose partner has left: the way to a link that brings them back. */
export function invitePartnerBack(): void {
  notice.value = null;
  screen.value = 'invite';
}

export function partnerJoined(t: TeamInfo | null | undefined = team.value): boolean {
  return !!t && t.names[partnerOf(t.seat)] !== null;
}

// Practice games.

/** Finds out whether this phone may start practice games, and which ones it's in. Quiet when offline. */
export async function checkPractice(): Promise<void> {
  try {
    practice.value = await api.fetchPractice();
  } catch {
    // Offline: the menu just doesn't offer practice yet.
  }
}

/**
 * Unlocks practice games with the key from a practice link. True if this
 * phone may now start them; false if the link has expired, been revoked, or
 * unlocked as many phones as it may.
 */
export async function unlockPractice(): Promise<boolean | 'offline'> {
  const key = practiceKey.value ?? '';
  try {
    const ok = key !== '' && (await api.unlockPractice(key));
    // Used up either way; offline keeps it, to try again.
    practiceKey.value = null;
    await checkPractice();
    return ok || (practice.value?.unlocked ?? false);
  } catch (error) {
    notice.value = whatNext(error);
    return 'offline';
  }
}

/** Opens the practice screen: games in progress, and starting a new one. */
export function openPractice(): void {
  notice.value = null;
  screen.value = 'practice';
  void checkPractice();
}

/** Starts a practice game, then waits on the invite screen for the partner. */
export async function startPracticeGame(name: string): Promise<void> {
  busy.value = true;
  notice.value = null;
  try {
    const t = await api.startPractice(name.trim());
    leaveRoom();
    keepTeam(t);
    enterRoom(t);
  } catch (error) {
    notice.value = `Couldn’t start a practice game. ${whatNext(error)}`;
  } finally {
    busy.value = false;
  }
}

/** Opens a practice game this phone is in. */
export function playPractice(teamId: string): void {
  notice.value = null;
  const t = practice.value?.games.find((g) => g.id === teamId);
  if (!t) return;
  if (team.value?.id !== t.id) leaveRoom();
  team.value = t;
  stats.value = undefined;
  enterRoom(t);
}

// Extra games.

/** Starts an extra game with a team, or goes back to the one that's going. */
export async function playExtra(teamId = team.value?.id): Promise<void> {
  if (!teamId || busy.value) return;
  notice.value = null;
  if (teamId === BOT_ID) {
    await playBot();
    return;
  }
  // The one this phone knows is going opens by its number. The partner may have just finished it,
  // and asking the server for the one that's going would then start another, with the win unseen.
  const known = teams.value?.find((t) => t.id === teamId);
  const going = known?.extra?.open;
  const onItsResults =
    screen.value === 'results' && team.value?.id === teamId && extraNumber.value === going;
  if (known && going && !onItsResults) {
    openExtra(known, going);
    return;
  }
  busy.value = true;
  try {
    const t = await api.startExtra(teamId);
    busy.value = false;
    if (t?.extra?.open) {
      selectTeam(teamId);
      keepTeam(t);
      openExtra(t, t.extra.open);
    } else {
      // While this was open, the partner started the last one, or left the team.
      const them = known?.names[partnerOf(known.seat)] ?? 'Your partner';
      const now = await checkTeam();
      notice.value =
        now?.id === teamId && !partnerJoined(now)
          ? `${them} left the team.`
          : 'You’ve played every extra game together.';
    }
  } catch (error) {
    busy.value = false;
    notice.value = `Couldn’t open an extra game. ${whatNext(error)}`;
  }
}

function openExtra(t: TeamInfo, n: number): void {
  leaveResults();
  selectTeam(t.id);
  enterRoom(t, t.today, n);
}

// The bot.

/** Opens the game with the bot that's going, or deals another. */
export async function playBot(): Promise<void> {
  if (busy.value) return;
  leaveResults();
  leaveRoom();
  const from = screen.value;
  notice.value = null;
  busy.value = true;
  try {
    const { dealBotGame, openBotRoom } = await import('./lib/bot-room');
    if (screen.value !== from) {
      busy.value = false;
      return;
    }
    const playing = (botView.value && botGame.value) ?? dealBotGame(botNumber());
    markPlayed();
    batch(() => {
      keepBotGame(playing);
      pickHomeTeam(BOT_ID);
      dropOpening();
      team.value = botTeam(today.value, playing.n);
      playMode.value = 'live';
      roomDate.value = today.value;
      extraNumber.value = playing.n;
    });
    // Stays busy until the game opens.
    socket = openBotRoom(playing, {
      today: today.value,
      onMessage: onRoomMessage,
      onStatus: onSocketStatus,
      onChange: (next) => {
        const news = botGame.value && toCount(botGame.value, next);
        keepBotGame(next);
        // Only for the metrics, so a miss is fine.
        if (news) api.countBotGame(news).catch(() => undefined);
      },
      onTrouble: () => {
        moveInFlight = false;
        busy.value = false;
        refuse('network');
      },
    });
  } catch {
    busy.value = false;
    notice.value = 'Couldn’t open the game. Check your connection and try again.';
  }
}

function keepBotGame(next: BotGame): void {
  botGame.value = next;
  saveBotGame(next);
}

// Two phones: the game room.

/**
 * Connects to a day's room (today's, or yesterday's to finish it), or an
 * extra game's. The first view decides which screen to show.
 */
function enterRoom(t: TeamInfo, day = t.today, extra: number | null = null): void {
  playMode.value = 'live';
  if (justJoined.value === t.id) justJoined.value = null;
  if (!partnerJoined(t)) screen.value = 'invite';
  if (socket && extraNumber.value === extra && (extra !== null || roomDate.value === day)) {
    // Already connected: show what we have.
    if (liveView.value && partnerJoined(t)) showRoom();
    return;
  }
  leaveResults();
  leaveRoom();
  roomDate.value = day;
  extraNumber.value = extra;
  busy.value = partnerJoined(t);
  // For the results of an invite's game, which say whether the day's puzzle is next.
  if (extra !== null) void loadToday(t.id);
  socket = openRoom({
    team: t.id,
    room: () => {
      if (extraNumber.value !== null) return { extra: extraNumber.value };
      return roomDate.value === null ? null : { date: roomDate.value };
    },
    onMessage: onRoomMessage,
    onStatus: onSocketStatus,
    onTurnedAway: () => void onTurnedAway(t.id),
  });
}

function leaveRoom(): void {
  socket?.close();
  socket = null;
  // The bot is only the current team while its game is up.
  if (isBot(team.value)) team.value = savedTeam.value ?? (teams.value ? null : undefined);
  roomDate.value = null;
  extraNumber.value = null;
  inviteGame.value = false;
  liveView.value = null;
  liveTeam.value = null;
  leaverName.value = null;
  revealAsk.value = null;
  withdrewReveal = false;
  partnerNotified.value = false;
  partnerSpelling.value = null;
  moveInFlight = false;
  saidFull = null;
}

/**
 * A game just won: the tiles celebrate, then the results come up. With Reduce
 * Motion, just the results, and the tune over them if sound is on.
 */
function celebrate(): void {
  const still = motion.reducedMotion();
  const words = view.value?.words;
  if (still && words?.[1] && words[2]) playTune({ 1: words[1], 2: words[2] });
  screen.value = still ? afterWin() : 'win';
}

/** Where a win leads: the results, or the end of the solo round. */
const afterWin = (): Screen => (playMode.value === 'solo' ? 'solo' : 'results');

/** The celebration is over, or was tapped past. */
export function finishWin(): void {
  if (screen.value === 'win') screen.value = afterWin();
}

/** Opens the game on this phone, saying what the partner played last. `news` is said first. */
function showRoom(news = ''): void {
  // A reconnect doesn't pull someone off a page they're reading.
  if (screen.value !== shownUnderPage()) return;
  if (over.value) {
    // Won while this phone was away: it gets to celebrate too, the first time it looks.
    const seen = team.value && roomKey.value && turnsSeen(team.value.id, roomKey.value);
    const unseen = typeof seen === 'number' && seen < (view.value?.turns.length ?? 0);
    if (unseen && status.value === 'won') celebrate();
    else if (screen.value !== 'win') screen.value = 'results';
    return;
  }
  if (screen.value !== 'turn') {
    const v = view.value;
    if (guiding.value && v?.turns.some((t) => t.seat === v.seat)) setGuide(null);
    resetTurn();
    restoreDraft();
    screen.value = 'turn';
    const last = lastTurn.value;
    if (last && last.seat !== seat.value)
      announce(`${news}${describeTurn(last, names.value)} ${turnLine()}`);
  }
}

/** Puts back the hint and guess that were being tried out before the game was closed. */
function restoreDraft(): void {
  const t = team.value;
  const saved = t && roomKey.value && loadDraft(t.id, roomKey.value);
  if (!saved) return;
  if (canHint() && saved.hint.every((d) => hand()[d.slot] === d.letter)) draft.value = saved.hint;
  if (canGuess()) guessDraft.value = saved.guess.slice(0, secretLength());
  if (!draft.value.length && guessDraft.value) mode.value = 'guess';
  // Straight back to what they'd chosen on a guided turn.
  if (myTurn.value && (draft.value.length || guessDraft.value)) chosen.value = mode.value;
}

// A phone in a pocket often drops the page, so what's being tried out is kept as it's typed.
effect(() => {
  const kept = { game: roomKey.value, hint: draft.value, guess: guessDraft.value };
  const t = team.peek();
  if (!t || !kept.game || playMode.peek() !== 'live' || screen.peek() !== 'turn') return;
  saveDraft(t.id, { ...kept, game: kept.game });
});

/** The game whose turn screen is up, on two phones. */
let lookingAt: string | null = null;
/** How many of its turns this phone had looked at before that screen opened. */
const seenBefore = signal(0);

/**
 * The hints for this player that are news: played since their last move, and not looked at on an
 * earlier visit to the game. On one phone, each turn opens for someone who hasn't seen them.
 */
export function freshHints(v: PlayerView): number {
  const lastMine = v.turns.findLastIndex((t) => t.seat === v.seat);
  const seen = playMode.value === 'live' ? seenBefore.value : 0;
  return v.turns.filter(
    (t, i) => i > lastMine && i >= seen && t.kind === 'hint' && t.seat !== v.seat,
  ).length;
}

// What's been looked at in the game, so the start screen and the turn screen can tell what's new.
effect(() => {
  const v = liveView.value;
  const played = roomKey.value;
  const t = team.peek();
  if (!v || !played || !t || playMode.value !== 'live') {
    lookingAt = null;
    return;
  }
  const looking = screen.value === 'turn' ? `${t.id} ${played}` : null;
  // Read before it's saved below, and kept while the screen is up, so a move that comes in is news.
  if (looking && looking !== lookingAt) seenBefore.value = turnsSeen(t.id, played) ?? 0;
  lookingAt = looking;
  if (screen.value === 'turn' || screen.value === 'win' || screen.value === 'results') {
    saveSeen(t.id, played, v.turns.length);
  }
});

// The start screen's copy keeps up with the game being played, so going back to it shows where
// things stand at once.
effect(() => {
  const v = liveView.value;
  const t = team.peek();
  if (!v || !t || t.practice || isBot(t)) return;
  if (extraNumber.peek() !== null) {
    extraViews.value = new Map(extraViews.peek()).set(t.id, v);
    return;
  }
  const day = roomDate.value;
  if (day === today.peek()) todayViews.value = new Map(todayViews.peek()).set(t.id, v);
  else if (day === addDays(today.peek(), -1) && (v.gaveUp || v.status === 'won'))
    yesterdayGames.value = new Map(yesterdayGames.peek()).set(t.id, null);
});

// While it's your turn and your partner is looking, they see how many letters you have down.
// It's told again whenever they come back, since nothing keeps it.
const spelling = computed(() => {
  const v = liveView.value;
  if (playMode.value !== 'live' || connection.value !== 'open' || !partnerOnline.value) return null;
  if (!v || over.value || !myTurn.value) return null;
  const count = mode.value === 'hint' ? draft.value.length : guessDraft.value.length;
  return `${moveNumber(v)} ${mode.value} ${count}`;
});
effect(() => {
  if (spelling.value === null) return;
  // Opening a game clears the letters and puts them back. Only where that ends up matters.
  queueMicrotask(tellSpelling);
});

let toldSpelling: string | null = null;
effect(() => {
  if (spelling.value === null) toldSpelling = null;
});

function tellSpelling(): void {
  const now = spelling.peek();
  if (now === null || now === toldSpelling) return;
  const [turn, kind, count] = now.split(' ');
  const sent = socket?.send({
    type: 'spelling',
    turn: Number(turn),
    kind: kind === 'hint' ? 'hint' : 'guess',
    count: Number(count),
  });
  if (sent) toldSpelling = now;
}

/** The partner put a letter down or took one back: a block comes or goes. */
function onSpelling({ turn, kind, count }: Spelling): void {
  const v = liveView.value;
  if (!v || myTurn.value || turn !== moveNumber(v)) return;
  if (screen.value === 'turn' && !guiding.value) motion.noteBoard(false);
  partnerSpelling.value = count > 0 ? { kind, count } : null;
}

/** How long before a partner hears the next knock, so it says hello and never nags. */
const KNOCK_GAP_MS = 1200;
let knockedAt = -Infinity;
let heardAt = -Infinity;

const canKnock = () =>
  playMode.value === 'live' && liveView.value !== null && !over.value && !guiding.value;

/**
 * A finger landed on the table, at a spot on the screen in percent: these tiles jostle. Every tap
 * counts, however fast. It's an Easter egg, so nothing on screen says it's there.
 */
export function tapTable(x: number, y: number): void {
  if (canKnock()) motion.jostle(x, y, 0.6);
}

/** The tap was a knock, not the start of a scroll: if the partner is looking, their tiles jostle. */
export function knock(x: number, y: number): void {
  if (!canKnock() || connection.value !== 'open' || !partnerOnline.value) return;
  const now = performance.now();
  if (now - knockedAt < KNOCK_GAP_MS) return;
  knockedAt = now;
  socket?.send({ type: 'knock', x: Math.round(x), y: Math.round(y) });
}

/** The partner knocked. The same gap holds here, whatever their phone sends. */
function onKnock({ x, y }: Knock): void {
  const now = performance.now();
  if (screen.value !== 'turn' || guiding.value || document.hidden) return;
  if (now - heardAt < KNOCK_GAP_MS / 2) return;
  heardAt = now;
  motion.jostle(x, y);
  announce(`${names.value[partner.value]} knocked.`);
}

function onSocketStatus(next: SocketStatus): void {
  connection.value = next;
  if (next === 'open') {
    if (notice.value === NOT_CONNECTED || notice.value === saidFull) notice.value = null;
    saidFull = null;
  }
  if (next !== 'closed') return;
  if (!liveView.value && busy.value) {
    // Never got in. It keeps trying, and opens the game if it gets through.
    busy.value = false;
    refuse('offline');
  }
  if (moveInFlight) moveUnanswered();
}

/** The connection went before the answer came. The word stays, to send again if it never got there. */
function moveUnanswered(): void {
  moveInFlight = false;
  busy.value = false;
  // Their first turn, with the hint still on the rack.
  if (screen.value === 'sign-hint') showRoom();
  refuse('offline');
}

/** Another phone took this seat with a new link, so this one is signed out. */
function onSeatMoved(): void {
  leaveRoom();
  busy.value = false;
  team.value = null;
  stats.value = undefined;
  playMode.value = 'local';
  screen.value = 'moved';
  // Drops the seat from the cookie and the lists.
  void checkTeam();
  void checkPractice();
}

/** The notice up because 2 Down is full, until the game connects again. */
let saidFull: string | null = null;

/**
 * The room wouldn't connect. That's usually the network, but a phone that was
 * asleep when its seat moved finds out here.
 */
async function onTurnedAway(teamId: string): Promise<void> {
  try {
    const held = await api.holdsSeat(teamId);
    if (held === true || !socket || team.value?.id !== teamId) return;
    if (held === false) onSeatMoved();
    else await follow(held.moved);
  } catch (error) {
    // The socket keeps trying either way. If 2 Down is full, that's worth saying, once.
    if (!(error instanceof api.ApiError) || !error.full || !socket || saidFull) return;
    saidFull = describeFull(error.full);
    notice.value = saidFull;
  }
}

/**
 * This game's team turned out to be one the two of them had already, so it's
 * on that one now, as extra game `extra`. Goes along, if the game was on screen.
 */
async function follow(teamId: string, extra?: number): Promise<void> {
  const here = GAME_SCREENS.has(screen.value) || screen.value === 'invite';
  leaveRoom();
  await checkTeam();
  const t = teams.value?.find((x) => x.id === teamId);
  if (!here || !t) return;
  const n = extra ?? leadingExtra(t);
  selectTeam(teamId);
  enterRoom(t, t.today, n);
}

function onRoomMessage(message: ServerMessage): void {
  if (message.type === 'game-moved') {
    void follow(message.team, message.extra);
    return;
  }
  if (message.type === 'seat-moved') {
    onSeatMoved();
    return;
  }
  if (message.type === 'refused') {
    if (moveInFlight) {
      moveInFlight = false;
      busy.value = false;
      if (screen.value === 'sign-hint') showRoom();
    }
    // Both tapped at once; the next view shows where things stand.
    if (message.reason !== 'already-asked') refuse(message.reason, message.detail);
    return;
  }

  if (message.type === 'spelling') {
    onSpelling(message);
    return;
  }
  if (message.type === 'knock') {
    onKnock(message);
    return;
  }

  // A view from another day's room (the server moved us on) starts afresh.
  const sameDay = extraNumber.value !== null || message.date === roomDate.value;
  const before = sameDay ? liveView.value : null;
  const askBefore = revealAsk.value;
  const moves = message.view.turns.slice(before?.turns.length ?? 0);
  if (before && moves.length > 0 && screen.value === 'turn')
    motion.noteBoard(moves.some((t) => t.seat === message.view.seat));
  revealAsk.value = message.revealAsk;
  partnerNotified.value = message.notified;
  const wasPaired = liveTeam.value !== null && bothSeated(liveTeam.value);
  const nameBefore = liveTeam.value?.names[partner.value] ?? null;
  // Without a hint in the invite, there's no game to see until they're here.
  const wasWaiting = before !== null || !partnerJoined();
  // Together, so nothing sees one day's view under another's date.
  batch(() => {
    liveView.value = message.view;
    liveTeam.value = message.team;
    if (bothSeated(message.team)) leaverName.value = null;
    else if (wasPaired) leaverName.value = nameBefore;
    inviteGame.value = message.invite ?? false;
    roomDate.value = message.date;
    // Played, so what they had down is on the board now.
    if (!before || moves.length > 0) partnerSpelling.value = null;
  });
  if (!sameDay && screen.value === 'turn') resetTurn();
  if (team.value && over.value && roomKey.value) {
    justFinished.set(team.value.id, roomKey.value);
  }
  if (team.value) {
    const filled = !partnerJoined(team.value) && bothSeated(message.team);
    keepTeam({
      ...(filled ? inviteUsed(team.value) : team.value),
      names: message.team.names,
      // For their dot on the start screen, once another partner is picked there.
      waiting: bothSeated(message.team) && myTurn.value && message.view.turns.length > 0,
    });
  }

  // The first view, or the partner just joined: open the game.
  if (!before || (!wasPaired && bothSeated(message.team))) {
    busy.value = false;
    // Only the invite screen waits for the partner. Anywhere else, don't pull them out of what
    // they're doing: the game waits on the start screen.
    // (`join` clears the code before opening the room, so a friend who just joined is still taken in.)
    const at = shownUnderPage();
    const elsewhere =
      at === 'code' ||
      (at === 'join' && joinCode.value !== null) ||
      (wasWaiting && at !== 'invite' && !GAME_SCREENS.has(at));
    if (!bothSeated(message.team)) {
      if (!elsewhere) screen.value = 'invite';
      return;
    }
    if (elsewhere && wasWaiting) {
      joinedElsewhere(message.team);
      return;
    }
    const joined = wasWaiting ? `${names.value[partner.value]} joined. ` : '';
    if (joined) announce(`${joined}${turnLine()}`);
    if (elsewhere) return;
    // If joining didn't play the hint they'd spelled, it goes before anything else shows.
    if (playAnswer()) return;
    showRoom(joined);
    return;
  }

  // They left the team, so there's nobody to play until someone joins. A finished game stays up.
  if (wasPaired && !bothSeated(message.team)) {
    busy.value = false;
    moveInFlight = false;
    if (screen.value === 'turn') screen.value = 'invite';
    announce(`${nameBefore ?? 'Your partner'} left the team.`);
    // There are no extra games to start without them.
    void checkTeam();
    return;
  }

  const newTurns = message.view.turns.slice(before.turns.length);
  const mine = newTurns.some((t) => t.seat === message.view.seat);
  if (mine) {
    // Even if the connection dropped before the answer came, the move was played.
    if (moveInFlight) busy.value = false;
    moveInFlight = false;
    draft.value = [];
    guessDraft.value = '';
    notice.value = null;
    // Only a turn with a choice counts: not the guided first one, nor one before any hint.
    if (guiding.value) setGuide(null);
    else if (screen.value === 'turn' && hinted(before)) learnTurn();
    chosen.value = null;
    askedAgain.value = false;
    if (screen.value === 'sign-hint') {
      if (team.value && roomKey.value)
        saveDraft(team.value.id, { game: roomKey.value, hint: [], guess: '' });
      showRoom();
    }
  }
  // Someone already spelling when their turn comes isn't interrupted with a question.
  else if (newTurns.length > 0 && myTurn.value && (draft.value.length || guessDraft.value))
    chosen.value = 'both';
  // Keys follow what's still possible: no hints once the partner has solved. After the last
  // guess there's nothing to type, so they stay as they are.
  if (!over.value) {
    if (mode.value === 'hint' && !canHint()) mode.value = 'guess';
    if (mode.value === 'guess' && !canGuess()) mode.value = 'hint';
  }

  if (message.view.gaveUp && !before.gaveUp) {
    screen.value = 'results';
    announce('The words are revealed.');
    return;
  }
  const them = names.value[partner.value];
  if (message.revealAsk === seat.value && askBefore !== seat.value) {
    announce(`Asked ${them} to reveal the words.`);
  } else if (message.revealAsk === partner.value && askBefore !== partner.value) {
    announce(`${them} wants to reveal the words.`);
  } else if (askBefore === seat.value && message.revealAsk === null && !withdrewReveal) {
    keptPlaying.value = `${them} wants to keep playing.`;
    notice.value = keptPlaying.value;
    announce(keptPlaying.value);
  }
  if (message.revealAsk === null) withdrewReveal = false;
  // It's old news once either of you has moved on.
  else if (notice.value === keptPlaying.value) notice.value = null;
  if (newTurns.length > 0 && notice.value === keptPlaying.value) notice.value = null;
  const latest = newTurns.at(-1);
  if (latest) {
    if (over.value && status.value === 'won' && screen.value === 'turn') {
      // Won while you watch: the last word glides in, then the celebration.
      setTimeout(() => {
        if (screen.value === 'turn' && status.value === 'won') celebrate();
      }, 450);
    } else if (over.value) screen.value = 'results';
    else announce(`${describeTurn(latest, names.value)} ${turnLine()}`);
  }
}

/**
 * The partner joined while this phone was doing something else. The start
 * screen says so, and the phone leaves the room, as in `leaveGame`.
 */
function joinedElsewhere(known: TeamView): void {
  const t = team.value;
  if (!t) return;
  noteJoined(t, known);
  leaveRoom();
}

/** Says who joined a team, now and on the start screen. */
function noteJoined(t: TeamInfo, { names: known }: Pick<TeamView, 'names'>): void {
  announce(`${known[partnerOf(t.seat)] ?? 'Your partner'} joined.`);
  if (t.practice) return;
  justJoined.value = t.id;
  void loadToday(t.id);
}

/** A team whose partner has just joined: its link, code and waiting hint are used up. */
function inviteUsed(t: TeamInfo): TeamInfo {
  const used = { ...t, invite: null, shortCode: null };
  delete used.hint;
  return used;
}

function bothSeated(t: TeamView): boolean {
  return t.names[1] !== null && t.names[2] !== null;
}

/** "Your turn." or "Sam’s turn." */
function turnLine(): string {
  return myTurn.value ? 'Your turn.' : `${names.value[partner.value]}’s turn.`;
}

// Spelling a hint.

/** Hints only help while the partner is still solving. */
export function canHint(): boolean {
  const v = view.value;
  return v !== null && !v.solved[partner.value];
}

/** Whether you still have your own word to guess. */
export function canGuess(): boolean {
  const v = view.value;
  return v !== null && !v.solved[seat.value];
}

export function setMode(next: 'hint' | 'guess'): void {
  if (next === mode.value) return;
  if (next === 'hint' ? !canHint() : !canGuess()) return;
  mode.value = next;
  notice.value = null;
  announce(next === 'hint' ? `Hint for ${names.value[partner.value]}.` : 'Guess your word.');
}

function hand(): string[] {
  return view.value?.hand ?? [];
}

/** Adds a letter from the hand, from tile `slot` when one was tapped. */
export function addLetter(letter: string, slot?: number): void {
  const next = compose.addLetter(hand(), draft.value, letter.toLowerCase(), slot);
  if (!next) {
    announce(`No ${upper(letter)} left in your tiles.`);
    // While a word is being played, its tiles are already moving.
    if (!busy.value) motion.nudge();
    return;
  }
  motion.launchFrom(motion.findKey(letter, next.at(-1)?.slot));
  draft.value = next;
  notice.value = null;
  announce(`${upper(letter)}. ${upper(compose.draftWord(next))}.`);
}

export function removeLetter(): void {
  const last = draft.value.at(-1);
  if (!last) return;
  motion.sendBack(last.letter, last.slot);
  draft.value = compose.removeLast(draft.value);
  notice.value = null;
  const left = compose.draftWord(draft.value);
  announce(
    left ? `${upper(last.letter)} removed. ${upper(left)}.` : `${upper(last.letter)} removed.`,
  );
}

/** The hand tile shown in each spot, left to right. */
export function tileOrder(tiles: readonly string[]): readonly number[] {
  return handOrders.value.get(tiles.join('')) ?? tiles.map((_, i) => i);
}

/** Moves the hand's tiles around, to see the letters fresh. The draft stays as it is. */
export function shuffleHand(): void {
  const tiles = hand();
  if (tiles.length < 2) return;
  const order = compose.shuffleOrder(tiles, tileOrder(tiles));
  motion.notePlaces();
  handOrders.value = new Map(handOrders.value).set(tiles.join(''), order);
  const used = compose.usedSlots(tiles, draft.value);
  const left = order.filter((i) => !used[i]).map((i) => upper(tiles[i] ?? ''));
  announce(`Tiles shuffled: ${left.join(', ')}.`);
}

export function clearDraft(): void {
  if (!draft.value.length) return;
  motion.sendAllBack(draft.value);
  draft.value = [];
  notice.value = null;
  announce('Hint cleared.');
}

// Typing a guess.

function secretLength(): number {
  return view.value?.lengths[seat.value] ?? 0;
}

export function addGuessLetter(letter: string): void {
  if (guessDraft.value.length >= secretLength()) return;
  motion.launchFrom(motion.findKey(letter));
  guessDraft.value += letter.toLowerCase();
  notice.value = null;
  announce(`${upper(letter)}. ${upper(guessDraft.value)}.`);
}

export function removeGuessLetter(): void {
  const last = guessDraft.value.at(-1);
  if (!last) return;
  motion.sendBack(last);
  guessDraft.value = guessDraft.value.slice(0, -1);
  notice.value = null;
  const left = guessDraft.value;
  announce(left ? `${upper(last)} removed. ${upper(left)}.` : `${upper(last)} removed.`);
}

export function clearGuess(): void {
  if (!guessDraft.value) return;
  motion.sendAllBack(Array.from(guessDraft.value, (letter) => ({ letter })));
  guessDraft.value = '';
  notice.value = null;
  announce('Guess cleared.');
}

// Whichever word the keyboard is on.

export function typeLetter(letter: string): void {
  if (soloWatching.value) return;
  if (mode.value === 'hint') addLetter(letter);
  else addGuessLetter(letter);
}

export function backspace(): void {
  if (soloWatching.value) return;
  if (mode.value === 'hint') removeLetter();
  else removeGuessLetter();
}

/** Holding the delete key: the whole hint, or the whole guess, goes back. */
export function clearAll(): void {
  if (mode.value === 'hint') clearDraft();
  else clearGuess();
}

export function submitMode(): void {
  if (soloWatching.value) return;
  if (mode.value === 'hint') void playHint();
  else void guess(guessDraft.value);
}

// Moves.

function refuse(reason: RefusalReason | 'network' | 'offline', detail?: string): void {
  notice.value = describeError(reason, detail, {
    partner: names.value[partner.value],
    length: secretLength(),
  });
  announce(notice.value);
  motion.shake();
}

async function submit(move: Move, words: string[]): Promise<void> {
  if (busy.value) return;
  if (playMode.value === 'live') {
    if (!myTurn.value) {
      refuse('not-your-turn');
      return;
    }
    // The tiles straighten, and then the server checks the word.
    batch(() => {
      busy.value = true;
      landing.value = true;
    });
    await motion.straighten();
    batch(() => {
      busy.value = false;
      landing.value = false;
    });
    sendMove(move);
    return;
  }
  if (playMode.value === 'opening') {
    if (move.kind === 'hint') await playFirstHint(move.word);
    return;
  }
  const solo = playMode.value === 'solo';
  const g = solo ? soloGame.value : game.value;
  if (!g) return;
  busy.value = true;
  notice.value = null;
  try {
    const lexicon = words.length > 0 ? await api.checkWords(words) : { isWord: () => false };
    const result = applyMove(g, currentSeat(g), move, lexicon);
    if (!result.ok) {
      refuse(result.error, result.detail);
      return;
    }
    // The word is checked. Let the move land before the phone is passed on.
    landing.value = true;
    await motion.straighten(result.turn.kind === 'guess' && result.turn.correct);
    // The last guess of the game goes straight on to the celebration.
    if (result.turn.kind === 'guess' && result.turn.correct && gameStatus(result.state) !== 'won')
      await motion.wave();
    if (solo) {
      motion.noteBoard(true);
      const won = partnerSolves(result.state);
      batch(() => {
        soloWatching.value = won !== null;
        soloMoved(result.state);
      });
      if (won) void watchSoloGuess(won);
      if (result.turn.kind === 'guess' && !result.turn.correct) {
        announce(`${upper(result.turn.guess)} isn’t it. Hints light up, guesses don’t.`);
      }
      return;
    }
    learnTurn();
    game.value = result.state;
    draft.value = [];
    guessDraft.value = '';
    save();
    if (gameStatus(result.state) === 'won') celebrate();
    else screen.value = 'handoff';
  } catch {
    refuse('network');
  } finally {
    batch(() => {
      busy.value = false;
      landing.value = false;
    });
  }
}

/** Sends a move to the room. The server checks the words; its answer comes as a view or a refusal. */
function sendMove(move: Move): void {
  const v = view.value;
  if (!v) return;
  if (!myTurn.value) {
    refuse('not-your-turn');
    return;
  }
  notice.value = null;
  if (!socket?.send({ type: 'move', turn: moveNumber(v), move })) {
    refuse('offline');
    return;
  }
  moveInFlight = true;
  busy.value = true;
  // A connection can die without closing, as when a phone changes networks. If no answer comes,
  // connect again: the view that arrives says whether the move was played.
  movesSent += 1;
  const sent = movesSent;
  setTimeout(() => {
    if (!moveInFlight || movesSent !== sent) return;
    socket?.reconnect();
    moveUnanswered();
  }, api.GIVE_UP_MS);
}

export async function playHint(): Promise<void> {
  const word = compose.draftWord(draft.value);
  if (word.length === 0) {
    refuse('too-short');
    return;
  }
  await submit({ kind: 'hint', word }, [word]);
}

export async function guess(raw: string): Promise<void> {
  const word = raw.trim().toLowerCase();
  if (!/^[a-z]+$/.test(word) || word.length !== secretLength()) {
    refuse('wrong-length');
    return;
  }
  // On this phone, the right word needs no dictionary check, and asking would hint at it.
  const g = playMode.value === 'solo' ? soloGame.value : game.value;
  const right = playMode.value !== 'live' && g && word === secretFor(g.puzzle, seat.value).word;
  await submit({ kind: 'guess', word }, right ? [] : [word]);
}

export async function pass(): Promise<void> {
  const v = view.value;
  if (!v || !(v.solved[1] || v.solved[2])) return;
  await submit({ kind: 'pass' }, []);
}
