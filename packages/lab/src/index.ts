/**
 * The rules of the games for two being tried out in the lab. The server and
 * the app both find them here, by the name in their address: /lab/<name>.
 * Their screens are in `apps/web/src/lab/games.ts`.
 */

import type { PairGame } from '@two-down/pair';
import { sameLetter } from './same-letter.ts';

const GAMES = new Map<string, PairGame>([['same-letter', sameLetter]]);

/** A game's rules, or undefined if there's none by that name. */
export const rulesOf = (name: string): PairGame | undefined => GAMES.get(name);

export * from './same-letter.ts';
