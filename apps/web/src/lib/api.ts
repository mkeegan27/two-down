/**
 * Calls to the Worker. The schedule and the play dictionary live there, never
 * in the static site, and so does everything about a two-phone team. The
 * phone's seat travels in an httpOnly cookie that no script here can read.
 */

import { signal } from '@preact/signals';
import {
  setLexicon,
  type IsoDate,
  type PastGame,
  type PastGames,
  type SentGames,
  type Lexicon,
  type SoloWord,
  type PlayerView,
  type RefusalReason,
  type Puzzle,
  type Seat,
  type TeamInfo,
  type LifetimeStats,
} from '@two-down/game';
import type { BotCount } from './bot';

/**
 * 2 Down has used up what its hosting allows: until midnight UTC (`today`), or
 * until its spending limit is raised (`later`).
 */
export type Full = 'today' | 'later';

/** Whether that's why the last request that failed did. */
export const full = signal<Full | null>(null);

/** Reads it from an answer: the server's own, or Cloudflare's error 1027 in its place. */
export function fullIn(status: number, text: string): Full | null {
  const told = status === 503 && /"full":"(today|later)"/.exec(text)?.[1];
  if (told) return told as Full;
  return status === 429 && /\b1027\b/.test(text) ? 'today' : null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** What the server said about it, if it was JSON. */
    readonly body: unknown = null,
    readonly full: Full | null = null,
  ) {
    super(message);
  }
}

/** How long to wait to be told something before saying it can't be reached. */
export const GIVE_UP_MS = 10_000;

/** `fetch`, noting that a request that got no answer says nothing about being full. */
async function reach(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (error) {
    full.value = null;
    throw error;
  }
}

async function call(path: string, init?: { method: 'POST'; body?: unknown }): Promise<unknown> {
  const res = await reach(path, {
    method: init?.method ?? 'GET',
    // Only when asking. A change may have been made even if the answer never comes.
    ...(init ? {} : { signal: AbortSignal.timeout(GIVE_UP_MS) }),
    headers: {
      accept: 'application/json',
      ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    full.value = fullIn(res.status, text);
    // Always 503, so it's never taken for a 429 of our own: someone trying too often.
    const status = full.value ? 503 : res.status;
    throw new ApiError(`${path} answered ${res.status}`, status, parsed(text), full.value);
  }
  return res.status === 204 ? null : res.json();
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// One phone.

/** The day's puzzle: both words and their decoys. */
export async function fetchPuzzle(date: IsoDate): Promise<Puzzle> {
  const body = (await call(`/api/puzzle/${date}`)) as { words: Puzzle['words'] };
  return { words: body.words };
}

/** A lexicon that knows exactly which of `words` are real. */
export async function checkWords(words: readonly string[]): Promise<Lexicon> {
  const unique = [...new Set(words)].sort();
  const body = (await call(`/api/words?w=${unique.join(',')}`)) as {
    words: Record<string, boolean>;
  };
  return setLexicon(Object.keys(body.words).filter((w) => body.words[w]));
}

/** The daily's past words, oldest first, for Down to one. */
export async function fetchPlayedWords(): Promise<string[]> {
  return ((await call('/api/played')) as { words: string[] }).words;
}

/** Every word this player has cleared in Down to one, on any of their phones. */
export async function fetchSolo(): Promise<SoloWord[]> {
  return ((await call('/api/down-to-one')) as { words: SoloWord[] }).words;
}

/** Keeps more of them, up to 20 at once. */
export async function sendSolo(words: readonly SoloWord[]): Promise<void> {
  const body = { words: words.map(({ id, bests }) => ({ id, bests })) };
  await call('/api/down-to-one', { method: 'POST', body });
}

/** Counts this player for today, for having given a hint in Down to one. */
export async function countSoloPlay(): Promise<void> {
  await call('/api/down-to-one/played', { method: 'POST' });
}

/** Counts a game with the bot: that it's started, how it ended, or both. */
export async function countBotGame(what: BotCount): Promise<void> {
  await call('/api/bot-game', { method: 'POST', body: what });
}

// Two phones.

/** The query that points a team route at one of this phone's teams. */
export const forTeam = (teamId: string) => `?team=${encodeURIComponent(teamId)}`;

/** Every team this phone has a seat on, its saved partner first. Empty if none. */
export async function fetchTeams(): Promise<TeamInfo[]> {
  return (await call('/api/teams')) as TeamInfo[];
}

/** Whether this phone still holds its seat on a team, or which team has taken that one in. */
export async function holdsSeat(teamId: string): Promise<boolean | { moved: string }> {
  try {
    const { moved } = (await call(`/api/team${forTeam(teamId)}`)) as { moved?: string };
    return moved === undefined ? true : { moved };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return false;
    throw error;
  }
}

/** Lifetime stats for one of this phone's teams: the pair, and each player. */
export async function fetchStats(teamId: string): Promise<LifetimeStats> {
  return (await call(`/api/team/stats${forTeam(teamId)}`)) as LifetimeStats;
}

/** The most games to say this phone has: a page of them. */
const MOST_HELD = 20;

/**
 * A team's finished games, newest first: the first of them, or the ones after game `after`.
 * Only the ones that aren't among `held` are sent in full.
 */
export async function fetchGames(
  teamId: string,
  { after, held = [] }: { after?: string; held?: readonly PastGame[] } = {},
): Promise<PastGames> {
  const next = after === undefined ? '' : `&after=${encodeURIComponent(after)}`;
  const ids = held.slice(0, MOST_HELD).map((g) => g.id);
  const have = ids.length === 0 ? '' : `&have=${encodeURIComponent(ids.join(','))}`;
  const sent = (await call(`/api/team/games${forTeam(teamId)}${next}${have}`)) as SentGames;
  const games = sent.games.flatMap(({ view, ...game }) => {
    const known = view ?? held.find((g) => g.id === game.id)?.view;
    return known ? [{ ...game, view: known }] : [];
  });
  return { games, more: sent.more };
}

/** This phone's view of a team's game today, for the start screen. Null until one of you opens it. */
export async function fetchToday(teamId: string): Promise<TodayGames> {
  return (await call(`/api/team/today${forTeam(teamId)}`)) as TodayGames;
}

export interface TodayGames {
  date: IsoDate;
  /** Whether the pair has the day's puzzle, rather than words of their own because one of them has had it. */
  daily: boolean;
  view: PlayerView | null;
  /** Yesterday's game, if it was left unfinished: the day's, or extra game `extra`. */
  yesterday: { date: IsoDate; view: PlayerView; extra?: number } | null;
  /** The extra game that's going, if there is one and either of you has opened it. */
  extra: PlayerView | null;
}

/** The site's public key, which a browser needs to subscribe to notifications. */
export async function fetchPushKey(): Promise<string> {
  return ((await call('/api/push')) as { key: string }).key;
}

/** Asks for notifications in this browser, for every team this phone is on. */
export async function startPush(subscription: PushSubscriptionJSON): Promise<void> {
  await call('/api/push', { method: 'POST', body: subscription });
}

export async function stopPush(endpoint: string): Promise<void> {
  await call('/api/push/stop', { method: 'POST', body: { endpoint } });
}

/** Starts an extra game with this team, or finds the one that's going. Null if none are left. */
export async function startExtra(teamId: string): Promise<TeamInfo | null> {
  try {
    return (await call(`/api/team/extra${forTeam(teamId)}`, { method: 'POST' })) as TeamInfo;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return null;
    throw error;
  }
}

/** Whether the site takes sign-ups for updates. */
export async function fetchUpdatesOpen(): Promise<boolean> {
  return ((await call('/api/updates')) as { open: boolean }).open;
}

/** Asks for an email to confirm a sign-up from. It never says if the address was known already. */
export async function signUpForUpdates(
  email: string,
): Promise<'sent' | 'bad-email' | 'wait' | 'failed'> {
  try {
    await call('/api/updates', { method: 'POST', body: { email } });
    return 'sent';
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) return 'bad-email';
    if (error instanceof ApiError && error.status === 429) return 'wait';
    return 'failed';
  }
}

const timeZoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A game that hasn't been sent to anyone yet, as the one starting it sees it. */
export interface Opening {
  /** Which words these are, or for an invited friend, which game. */
  puzzle: string;
  view: PlayerView;
}

/** The tiles for the first hint of a new team's game, before there's a team. */
export async function fetchOpening(): Promise<Opening> {
  return (await call('/api/opening')) as Opening;
}

/** The same with `word` played as the hint, or why it can't be. */
export async function tryOpening(
  word: string,
): Promise<Opening | { refused: RefusalReason; detail?: string }> {
  const query = new URLSearchParams({ hint: word });
  return (await call(`/api/opening?${query}`)) as Awaited<ReturnType<typeof tryOpening>>;
}

/**
 * Starts a team with this phone in seat 1, in this phone's time zone, and
 * maybe a first hint waiting for the partner. Its other teams stay.
 */
export async function startTeam(
  name: string,
  hint?: { puzzle: string; word: string },
): Promise<TeamInfo> {
  return (await call('/api/team', {
    method: 'POST',
    body: { name, timeZone: timeZoneHere(), hint },
  })) as TeamInfo;
}

/** A fresh join link for the partner's seat, replacing any open one. */
export async function newInvite(teamId: string): Promise<TeamInfo> {
  return (await call(`/api/team/invite${forTeam(teamId)}`, { method: 'POST' })) as TeamInfo;
}

/** Forgets this phone's seat on one team. */
export async function leaveTeam(teamId: string): Promise<void> {
  await call(`/api/team/leave${forTeam(teamId)}`, { method: 'POST' });
}

/** A code to type on another screen, and when it stops working. */
export type ShortCode = NonNullable<TeamInfo['shortCode']>;

/** A fresh four-letter code for the open join link, making a new link if there isn't one. */
export async function newShortCode(teamId: string): Promise<TeamInfo> {
  return (await call(`/api/team/code${forTeam(teamId)}`, { method: 'POST' })) as TeamInfo;
}

/**
 * The join link a four-letter code stands for, 'unknown' if there's no such
 * code, or 'wait' after too many wrong tries.
 */
export async function lookUpShortCode(
  code: string,
): Promise<{ invite: string } | 'unknown' | 'wait'> {
  try {
    return (await call(`/api/code/${encodeURIComponent(code)}`)) as { invite: string };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return 'unknown';
    if (error instanceof ApiError && error.status === 429) return 'wait';
    throw error;
  }
}

/** A code that puts this browser's teams in the Home Screen app too. */
export async function newAppCode(): Promise<ShortCode> {
  return (await call('/api/teams/code', { method: 'POST' })) as ShortCode;
}

/**
 * Adds the teams a code from the browser stands for, and says which are new
 * here. Or why it can't: no such code, too many wrong tries, or too many teams.
 */
export async function bringTeams(
  code: string,
): Promise<{ teams: TeamInfo[]; added: string[] } | 'unknown' | 'wait' | 'full'> {
  try {
    return (await call('/api/teams/bring', { method: 'POST', body: { code } })) as {
      teams: TeamInfo[];
      added: string[];
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return 'unknown';
    if (error instanceof ApiError && error.status === 429) return 'wait';
    if (error instanceof ApiError && error.status === 409) return 'full';
    throw error;
  }
}

export interface InvitePreview {
  /** Who sent the link. */
  from: string | null;
  /** The seat's name, when the link moves an existing seat to a new phone. */
  name: string | null;
  /** The seat the link is for. */
  seat?: Seat;
  /** Set when the link is to a practice game. */
  practice?: true;
  /** Set when this phone sent the link itself. */
  own?: true;
  /** The first hint, when they sent one with the link, and how long the word it's for is. */
  hint?: NonNullable<TeamInfo['hint']>;
  length?: number;
}

/** A link that no longer works, and who sent it, if it only got too old or someone else used it (`taken`). */
export interface GoneInvite {
  gone: true;
  from?: string | undefined;
  taken?: true | undefined;
}

/** Who a join link is from. One this phone joined with already says which team that is. */
export async function peekInvite(
  code: string,
): Promise<InvitePreview | GoneInvite | { joined: string }> {
  try {
    return (await call(`/api/join/${encodeURIComponent(code)}`)) as
      InvitePreview | { joined: string };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 410)) {
      const { from, taken } = (error.body ?? {}) as Partial<GoneInvite>;
      return { gone: true, from, taken };
    }
    throw error;
  }
}

/** The tiles for a friend's first hint, before they join: the game waiting behind the link. */
export async function fetchInvitedTurn(code: string): Promise<Opening> {
  return (await call(`/api/join/${encodeURIComponent(code)}/turn`)) as Opening;
}

/** The same with `word` played as their hint, or why it can't be. */
export async function tryInvitedTurn(
  code: string,
  word: string,
): Promise<Opening | { refused: RefusalReason; detail?: string }> {
  const query = new URLSearchParams({ hint: word });
  return (await call(`/api/join/${encodeURIComponent(code)}/turn?${query}`)) as Awaited<
    ReturnType<typeof tryInvitedTurn>
  >;
}

/**
 * Takes the seat a join link offers, and plays `hint` there if the friend has
 * spelled one. Null if the link no longer works.
 */
export async function joinTeam(
  code: string,
  name: string,
  hint?: string,
): Promise<TeamInfo | null> {
  try {
    return (await call('/api/join', { method: 'POST', body: { code, name, hint } })) as TeamInfo;
  } catch (error) {
    if (error instanceof ApiError && error.status === 410) return null;
    throw error;
  }
}

/**
 * The link a partner opens to join, for a code from `TeamInfo.invite`. Both
 * addresses open the same screen. One with a hint in it is at /hint, so chats
 * preview it with a card that says so (`hintPage` in vite.config.ts).
 */
export function joinLink(code: string, hint: boolean): string {
  return `${location.origin}/${hint ? 'hint' : 'join'}/${code}`;
}

/** The link that opens a team's game on a partner's phone that's already on it: today's, `day`'s, or an extra one. */
export function playLink(teamId: string, which: { day?: IsoDate; extra?: number } = {}): string {
  const query = which.extra ? `?extra=${which.extra}` : which.day ? `?day=${which.day}` : '';
  return `${location.origin}/play/${teamId}${query}`;
}

/**
 * Whether this page was opened from a play link: the team it's for, '' for a
 * bare /play (the saved partner), or null if it wasn't.
 */
export function playLinkTeam(path = location.pathname): string | null {
  const match = /^\/play(?:\/([\w-]+))?\/?$/.exec(path);
  return match ? (match[1] ?? '') : null;
}

/** Whether this page was opened from a join link, even a garbled one. */
export function isJoinLink(path = location.pathname): boolean {
  return /^\/(join|hint)(\/|$)/.test(path);
}

/**
 * The join code in this page's address, if it was opened from a join link.
 * Copying from a share sheet can take the message along with the link, and
 * pasting both leaves the message on the end of the address. A browser may
 * drop the line break between them, so a real code (two 16-character tokens)
 * is also read by its length.
 */
export function joinCodeInPath(path = location.pathname): string | null {
  const match =
    /^\/(?:join|hint)\/([\w-]{16}\.[\w-]{16})/.exec(path) ??
    /^\/(?:join|hint)\/([\w-]+\.[\w-]+)\/?(?:$|%20|%0A|%0D)/i.exec(path);
  return match?.[1] ?? null;
}

// Practice games, for phones a practice link has unlocked.

export interface PracticeStatus {
  /** Whether this phone may start practice games. */
  unlocked: boolean;
  /** The practice games it has a seat in, newest first. */
  games: TeamInfo[];
}

/** Whether this phone may start practice games, and the ones it's in. */
export async function fetchPractice(): Promise<PracticeStatus> {
  return (await call('/api/practice')) as PracticeStatus;
}

/** Unlocks practice games on this phone. False if the link no longer works. */
export async function unlockPractice(key: string): Promise<boolean> {
  try {
    await call('/api/practice/unlock', { method: 'POST', body: { key } });
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 410) return false;
    throw error;
  }
}

/** Starts a practice game with this phone in seat 1, and a join link for the partner. */
export async function startPractice(name: string): Promise<TeamInfo> {
  return (await call('/api/practice/game', {
    method: 'POST',
    body: { name, timeZone: timeZoneHere() },
  })) as TeamInfo;
}

/** The key in this page's address, if it was opened from a practice link. */
export function practiceKeyInPath(
  loc: Pick<Location, 'pathname' | 'search'> = location,
): string | null {
  if (!/^\/practice\/?$/.test(loc.pathname)) return null;
  return new URLSearchParams(loc.search).get('key') ?? '';
}
