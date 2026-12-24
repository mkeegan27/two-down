/** What 2 Down's notifications say, when they're sent, and the page they open. */

import {
  turnsTaken,
  type ClientMessage,
  type GameState,
  type Seat,
  type TeamView,
} from '@two-down/game';
import type { NoticeText } from '@two-down/pair/server';
import type { RoomRecord } from './referee.ts';

/**
 * What to tell `seat` now that `state` has changed. The voice is plain: what
 * happened, then whose turn it is. It never includes a letter from the game,
 * because a lock screen isn't private.
 */
export function turnNotice(
  state: GameState,
  seat: Seat,
  names: TeamView['names'],
): NoticeText | null {
  const turn = state.turns.at(-1);
  if (!turn || turn.seat === seat) return null;
  const them = names[turn.seat] ?? 'Your partner';
  switch (turn.kind) {
    case 'hint':
      return { title: `${them} left you a hint`, body: 'Your turn.' };
    case 'pass':
      return { title: `${them} passed`, body: 'Your turn.' };
    case 'guess':
      if (!turn.correct) return { title: `${them} guessed and missed`, body: 'Your turn.' };
      return state.turns.some((t) => t.seat === seat && t.kind === 'guess' && t.correct)
        ? { title: 'You solved it!', body: `You and ${them}, in ${turnsTaken(state.turns)} turns.` }
        : { title: `${them} got their word`, body: 'Your turn.' };
  }
}

/**
 * What to notify the partner of, now that `from` has sent `message` and the
 * room has changed. Null when there's nothing to say: they're looking at the
 * game, it's a practice game, or it's over because they both agreed.
 */
export function noticeAfter(
  room: RoomRecord,
  from: Seat,
  message: ClientMessage['type'],
  names: TeamView['names'],
  partnerLooking: boolean,
): NoticeText | null {
  if (room.practice || room.gaveUp || partnerLooking) return null;
  // Turning down a reveal leaves the turn where it was, and they've heard about that.
  if (message === 'keep-playing') return null;
  if (message === 'reveal') {
    return {
      title: `${names[from] ?? 'Your partner'} wants to reveal the words`,
      body: 'Agree, or keep playing.',
    };
  }
  return turnNotice(room.state, from === 1 ? 2 : 1, names);
}

/** The page a notice about a team's game opens. */
export const gamePath = ({ teamId, date, extra }: Pick<RoomRecord, 'teamId' | 'date' | 'extra'>) =>
  `/play/${teamId}?${extra === undefined ? `day=${date}` : `extra=${extra}`}`;
