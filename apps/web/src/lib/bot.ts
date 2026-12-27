/**
 * The bot: a partner for games on your own. On screen it's one more person to
 * play with, but its games are played on this phone (see `bot-room.ts`), never
 * on the server, which only counts how many there are.
 */

import {
  gameStatus,
  turnsTaken,
  type GameState,
  type IsoDate,
  type TeamInfo,
} from '@two-down/game';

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

/** What the metrics count about a game: that it's started, how it ended, or both. */
export interface BotCount {
  started: boolean;
  over: { won: boolean; turns: number } | null;
}

const youMoved = ({ state }: BotGame) => state.turns.some((t) => t.seat === BOT_PARTNER);
const isDone = ({ state, gaveUp }: BotGame) => gaveUp || gameStatus(state) !== 'playing';

/** What there is to count now that a game has gone from `before` to `after`. Without a move of yours, nothing. */
export function toCount(before: BotGame, after: BotGame): BotCount | null {
  if (!youMoved(after)) return null;
  const started = !youMoved(before);
  const ended = isDone(after) && !isDone(before);
  if (!started && !ended) return null;
  const won = !after.gaveUp && gameStatus(after.state) === 'won';
  return { started, over: ended ? { won, turns: turnsTaken(after.state.turns) } : null };
}
