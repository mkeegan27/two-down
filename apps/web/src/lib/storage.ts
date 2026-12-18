/**
 * What the one-phone game keeps on the device: today's game, so a reload or
 * a locked phone doesn't lose it, and the two players' names. Nothing leaves
 * the phone. With two phones (milestone 4) the game moves to the server.
 */

import type { GameState, IsoDate } from '@two-down/game';
import type { Names } from './describe';

const PREFIX = '2down:';
const NAMES_KEY = `${PREFIX}names`;
const GAME_PREFIX = `${PREFIX}game:`;

export interface SavedGame {
  version: 1;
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
  return saved?.version === 1 && saved.date === date ? saved : null;
}

/** Saves today's game and forgets any other day's. */
export function saveGame(game: SavedGame): void {
  write(GAME_PREFIX + game.date, game);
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
