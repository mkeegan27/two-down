import { currentSeat, partnerOf, type PlayerView, type TeamInfo } from '@two-down/game';
import { hasExtra } from '../components/ExtraGame';
import {
  botView,
  extraViews,
  leadingExtra,
  onDaysPuzzle,
  partnerJoined,
  todayViews,
} from '../store';
import { isBot } from './bot';
import { isOver } from './describe';

export function partnerName(t: TeamInfo): string | null {
  return t.names[partnerOf(t.seat)];
}

/**
 * The game a pair plays next: an extra one that's going, or the one for the day. That's the
 * daily, or an extra game too if one of them has had the daily with someone else.
 */
export function nextGame(t: TeamInfo | null) {
  // Once one with the bot is over, the next is a new one, as if it were the first.
  if (isBot(t)) {
    const n = t?.extra?.open ?? null;
    return { n, view: botView.value, dayOver: false, again: false, theirMove: false };
  }
  const day = t ? todayViews.value.get(t.id) : undefined;
  const extra = t ? extraViews.value.get(t.id) : undefined;
  // An extra game comes first if it's from today, or once the day's is over.
  const n =
    !isOver(extra) && (isOver(day) || leadingExtra(t) !== null) ? (t?.extra?.open ?? null) : null;
  const view = n === null ? day : extra;
  return {
    /** Which extra game it is, or null for the day's own. */
    n,
    view,
    dayOver: isOver(day),
    /** The last one is over, and there's another to start. */
    again: isOver(view) && hasExtra(t),
    /** Nothing to do in it until the partner moves. */
    theirMove: !!view && !isOver(view) && currentSeat(view) !== view.seat,
  };
}

/** "Play with Sam", or what fits before anyone has joined, or once it's over. */
export function playLabel(t: TeamInfo | null, view: PlayerView | null | undefined): string {
  if (!t) return 'Play on two phones';
  const name = partnerName(t);
  if (t.hint) return 'See your invite';
  if (!partnerJoined(t) || !name) return 'Invite your partner';
  // One line on the narrowest phone, so it's the height of the block it replaces.
  // Who it's with is just above, under "Playing with".
  if (isOver(view)) return onDaysPuzzle(t) ? 'See the daily' : 'See the extra game';
  // They opened last night's invite this morning: that game comes first.
  if (t.late) return 'Finish yesterday’s game';
  return `Play with ${name}`;
}
