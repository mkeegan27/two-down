/**
 * The bot: a partner for games on your own. On screen it's one more person to
 * play with, but its games are played on this phone (see `bot-room.ts`), never
 * on the server, and count toward nothing.
 */

import { type GameState, type IsoDate, type TeamInfo } from '@two-down/game';

/** Not an id a team could have. */
export const BOT_ID = 'bot';
export const BOT_NAMES = { 1: 'You', 2: 'Bot' } as const;
/** The player's seat. */
export const BOT_PARTNER = 1;

/** A game with the bot, as this phone keeps it. */
export interface BotGame {
  /** Which one it is for this phone, counting from 1. */
  n: number;
  state: GameState;
  /** Set when the player gave up and revealed the words. */
  gaveUp: boolean;
}

export const isBot = (t: Pick<TeamInfo, 'id'> | null | undefined) => t?.id === BOT_ID;

/** The two of you as a team. Every game is an extra one, and there's always another. */
export function botTeam(today: IsoDate, open: number): TeamInfo {
  return {
    id: BOT_ID,
    seat: BOT_PARTNER,
    names: BOT_NAMES,
    today,
    hasPuzzle: true,
    invite: null,
    shortCode: null,
    extra: { open, today: true, left: 1 },
  };
}
