/**
 * What the one-phone game keeps on the device: today's game, so a reload or
 * a locked phone doesn't lose it, and the two players' names. Nothing leaves
 * the phone. A game with the bot is kept the same way. A two-phone game lives on the server; the phone keeps only its
 * seat cookie, which no script can read, the hint or guess being tried out, and
 * what the start screen, stats and list of games last showed. Scores in Down to one are on
 * the server too, with a copy here so they're there right away.
 */

import type {
  GameState,
  IsoDate,
  LifetimeStats,
  PastGames,
  SoloWord,
  TeamInfo,
} from '@two-down/game';
import type { TodayGames } from './api';
import type { BotGame } from './bot';
import type { Draft } from './compose';
import type { Names } from './describe';

const PREFIX = '2down:';
const NAMES_KEY = `${PREFIX}names`;
const PLAYED_KEY = `${PREFIX}played`;
const VISITED_KEY = `${PREFIX}visited`;
const GUIDE_KEY = `${PREFIX}guide`;
const LEARNED_KEY = `${PREFIX}learned`;
const PUSH_SENT_KEY = `${PREFIX}push-sent`;
const GAME_PREFIX = `${PREFIX}game:`;

/**
 * Bumped whenever the saved game's shape changes, so a game saved by an older
 * build is dropped instead of crashing this one. 2: hints became Wordle rows.
 */
const VERSION = 2;

export interface SavedGame {
  version: typeof VERSION;
  date: IsoDate;
  state: GameState;
  /** Set when the players gave up and revealed the words. */
  gaveUp: boolean;
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    // Private browsing or a corrupt value: start fresh rather than fail.
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the game still plays, it just won't survive a reload.
  }
}

export function loadGame(date: IsoDate): SavedGame | null {
  const saved = read(GAME_PREFIX + date) as SavedGame | null;
  return saved?.version === VERSION && saved.date === date ? saved : null;
}

/** Saves today's game and forgets any other day's. */
export function saveGame(game: Omit<SavedGame, 'version'>): void {
  write(GAME_PREFIX + game.date, { version: VERSION, ...game });
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(GAME_PREFIX) && key !== GAME_PREFIX + game.date) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Nothing to tidy.
  }
}

export function clearGame(date: IsoDate): void {
  try {
    localStorage.removeItem(GAME_PREFIX + date);
  } catch {
    // Nothing to clear.
  }
}

const BOT_KEY = `${PREFIX}bot`;

/** The last game with the bot, going or over. */
export function loadBotGame(): BotGame | null {
  const saved = read(BOT_KEY) as { version: number; game: BotGame } | null;
  return saved?.version === VERSION ? saved.game : null;
}

export function saveBotGame(game: BotGame): void {
  write(BOT_KEY, { version: VERSION, game });
}

/** A hint and a guess being tried out in a two-phone game, kept while waiting for the partner. */
export interface SavedDraft {
  /** Which game it's for: its date, or `extra-3`. */
  game: string;
  hint: Draft;
  guess: string;
}

const draftKey = (teamId: string) => `${PREFIX}draft:${teamId}`;

export function loadDraft(teamId: string, game: string): SavedDraft | null {
  const saved = read(draftKey(teamId)) as Partial<SavedDraft> | null;
  return saved?.game === game && Array.isArray(saved.hint) && typeof saved.guess === 'string'
    ? (saved as SavedDraft)
    : null;
}

/** Keeps a team's draft, or forgets it once there's nothing in it. */
export function saveDraft(teamId: string, draft: SavedDraft): void {
  if (draft.hint.length > 0 || draft.guess) {
    write(draftKey(teamId), draft);
    return;
  }
  try {
    localStorage.removeItem(draftKey(teamId));
  } catch {
    // Nothing to forget.
  }
}

/** Forgets what this phone kept about a team it has left. */
export function forgetTeam(teamId: string): void {
  try {
    localStorage.removeItem(draftKey(teamId));
    localStorage.removeItem(seenKey(teamId, ''));
    localStorage.removeItem(seenKey(teamId, 'extra'));
    localStorage.removeItem(statsKey(teamId));
    localStorage.removeItem(gamesKey(teamId));
  } catch {
    // Nothing to forget.
  }
}

/** What the start screen last showed, so it opens looking right while it checks for news. */
export interface SavedHome {
  /** Bumped whenever the shape of a team or a view changes, like VERSION above. */
  version: typeof HOME_VERSION;
  teams: readonly TeamInfo[];
  /** Each team's games, by its id. Good only on the day they're from. */
  games: Readonly<Record<string, TodayGames>>;
}

const HOME_VERSION = 1;
const HOME_KEY = `${PREFIX}home`;

export function loadHome(): SavedHome | null {
  const saved = read(HOME_KEY) as SavedHome | null;
  return saved?.version === HOME_VERSION && Array.isArray(saved.teams) ? saved : null;
}

export function saveHome(home: Omit<SavedHome, 'version'>): void {
  // Join codes let someone take a seat, and the start screen never shows them.
  const teams = home.teams.map((t) => ({ ...t, invite: null, shortCode: null }));
  write(HOME_KEY, { version: HOME_VERSION, ...home, teams });
}

/** Bumped whenever the shape of the stats changes, like VERSION above. */
const STATS_VERSION = 2;
const statsKey = (teamId: string) => `${PREFIX}stats:${teamId}`;

/** A team's stats as this phone last saw them, so their screen opens on numbers. */
export function loadSavedStats(teamId: string): LifetimeStats | undefined {
  const saved = read(statsKey(teamId)) as { version: number; stats: LifetimeStats } | null;
  return saved?.version === STATS_VERSION ? saved.stats : undefined;
}

export function saveStats(teamId: string, stats: LifetimeStats): void {
  write(statsKey(teamId), { version: STATS_VERSION, stats });
}

/** Bumped whenever the shape of a finished game or its view changes, like VERSION above. */
const GAMES_VERSION = 1;
const gamesKey = (teamId: string) => `${PREFIX}games:${teamId}`;

/** The newest of a team's finished games as this phone last saw them, so their list opens on them. */
export function loadSavedGames(teamId: string): PastGames | undefined {
  const saved = read(gamesKey(teamId)) as { version: number; page: PastGames } | null;
  return saved?.version === GAMES_VERSION ? saved.page : undefined;
}

export function saveGames(teamId: string, page: PastGames): void {
  write(gamesKey(teamId), { version: GAMES_VERSION, page });
}

/** How far into a two-phone game this phone has looked. */
interface Seen {
  /** Which game: its day, or `extra-3`. */
  date: string;
  turns: number;
}

/** Kept apart for the days' games and the extra ones, so neither forgets the other. */
const seenKey = (teamId: string, game: string) =>
  `${PREFIX}${game.startsWith('extra') ? 'seen-extra' : 'seen'}:${teamId}`;

function loadSeen(teamId: string, game: string): Seen | null {
  const saved = read(seenKey(teamId, game)) as Partial<Seen> | null;
  return typeof saved?.date === 'string' && typeof saved.turns === 'number'
    ? (saved as Seen)
    : null;
}

/** How many turns of `game` this phone has looked at, or null if it's never opened it. */
export function turnsSeen(teamId: string, game: string): number | null {
  const seen = loadSeen(teamId, game);
  return seen?.date === game ? seen.turns : null;
}

/** Notes what's been looked at. Finishing yesterday's game doesn't undo today's. */
export function saveSeen(teamId: string, game: string, turns: number): void {
  const before = loadSeen(teamId, game);
  if (!game.startsWith('extra') && before && before.date > game) return;
  write(seenKey(teamId, game), { date: game, turns } satisfies Seen);
}

export function loadNames(): Names | null {
  const names = read(NAMES_KEY);
  if (
    Array.isArray(names) &&
    names.length === 2 &&
    names.every((n): n is string => typeof n === 'string')
  ) {
    return { 1: names[0] ?? '', 2: names[1] ?? '' };
  }
  return null;
}

export function saveNames(names: Names): void {
  write(NAMES_KEY, [names[1], names[2]]);
}

/** This phone's copy of the scores in Down to one, the solo game. */
export interface SoloScores {
  /** Bumped whenever the shape changes, like VERSION above. */
  version: typeof SOLO_VERSION;
  /** In the order they were first cleared. */
  words: readonly SoloWord[];
  /** The word to play next. */
  next: { id: string; word: string } | null;
}

/** The first word everyone gets in Down to one. The rest come with the game's own file. */
export const FIRST_SOLO_WORD = { id: '1', word: 'dolphin' };

const SOLO_VERSION = 1;
const SOLO_KEY = `${PREFIX}down-to-one`;

function savedSolo(): SoloScores | null {
  const saved = read(SOLO_KEY) as SoloScores | null;
  return saved?.version === SOLO_VERSION && Array.isArray(saved.words) ? saved : null;
}

/** Whether this phone has a copy, even an empty one. Browsers can clear it and leave the cookies. */
export const hasSoloCopy = () => savedSolo() !== null;

/** Drops a copy with no words in it, so the server is asked again. */
export function forgetEmptySolo(): void {
  if (savedSolo()?.words.length !== 0) return;
  try {
    localStorage.removeItem(SOLO_KEY);
  } catch {
    // Nothing was saved, then.
  }
}

export function loadSolo(): SoloScores {
  return savedSolo() ?? { version: SOLO_VERSION, words: [], next: null };
}

export function saveSolo(scores: SoloScores): void {
  write(SOLO_KEY, scores);
}

/** Whether this phone has ever been on a team or started a one-phone game. */
export function loadPlayed(): boolean {
  return read(PLAYED_KEY) === true || loadNames() !== null;
}

export function savePlayed(): void {
  write(PLAYED_KEY, true);
}

/** The day this phone last told the server it had been opened. */
export const loadVisited = () => read(VISITED_KEY);

export function saveVisited(date: IsoDate): void {
  write(VISITED_KEY, date);
}

/** The team this phone was invited to for its first game, until its first turn there is played. */
export function loadGuide(): string | null {
  const id = read(GUIDE_KEY);
  return typeof id === 'string' ? id : null;
}

export function saveGuide(teamId: string | null): void {
  write(GUIDE_KEY, teamId);
}

/** What the server was last told about notifications, and when: see `syncPush`. */
export const loadPushSent = () => read(PUSH_SENT_KEY);

export function savePushSent(sent: string | null): void {
  write(PUSH_SENT_KEY, sent);
}

/** Who on this phone has played a turn with both words up, and needs no more telling how. */
export function loadLearned(): readonly string[] {
  const saved = read(LEARNED_KEY);
  return Array.isArray(saved) && saved.every((s): s is string => typeof s === 'string')
    ? saved
    : [];
}

export function saveLearned(learned: readonly string[]): void {
  write(LEARNED_KEY, learned);
}
