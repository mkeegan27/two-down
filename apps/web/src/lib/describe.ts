/**
 * Everything the game says in words: tile states, hints and errors. Screen
 * readers hear these, and the visible text uses the same phrases, so the game
 * reads the same whichever way you take it in.
 */

import { ApiError, full, type Full } from './api';
import { MAX_TURNS, MIN_HINT_LENGTH } from '@two-down/game';
import type { BestHint, PlayerView, RefusalReason, Seat, TileColor, Turn } from '@two-down/game';

/** Why a move went nowhere, until the connection is back. */
export const NOT_CONNECTED = 'Not connected. Trying again…';

export type Names = Readonly<Record<Seat, string>>;

export const COLOR_NAME: Record<TileColor, string> = {
  green: 'right spot',
  yellow: 'in the word',
  grey: 'not in the word',
};

export const upper = (word: string) => word.toUpperCase();

/** "Turn 3 of 9", or past the cap: "Turn 11, past 9". Once solved: "Solved in 3 turns". */
export function turnLabel(n: number, solved = false): string {
  if (solved) return `Solved in ${n} turns`;
  return n <= MAX_TURNS ? `Turn ${n} of ${MAX_TURNS}` : `Turn ${n}, past ${MAX_TURNS}`;
}

/** "H right spot, A right spot, R right spot, E in the word" */
export function describeColors(word: string, colors: readonly TileColor[]): string {
  return Array.from(word)
    .map((letter, i) => `${upper(letter)} ${COLOR_NAME[colors[i] ?? 'grey']}`)
    .join(', ');
}

/** "HARE: H right spot, A right spot, R right spot, E in the word." */
export function describeRow(word: string, colors: readonly TileColor[]): string {
  return `${upper(word)}: ${describeColors(word, colors)}.`;
}

const ORDINALS = ['1st', '2nd', '3rd'];
export const ordinal = (n: number) => ORDINALS[n - 1] ?? `${n}th`;

/**
 * What the hints say about a word, as a sentence: "2nd letter O, 3rd letter L.
 * Also in it: D, H, I, N, P. Not in it: E."
 */
export function describeKnowledge(k: {
  known: readonly (string | null)[];
  elsewhere: readonly string[];
  absent: readonly string[];
}): string {
  const placed = k.known.flatMap((letter, i) =>
    letter ? [`${ordinal(i + 1)} letter ${upper(letter)}`] : [],
  );
  const parts: string[] = [];
  if (placed.length > 0) parts.push(`${placed.join(', ')}.`);
  if (k.elsewhere.length > 0) parts.push(`Also in it: ${k.elsewhere.map(upper).join(', ')}.`);
  if (k.absent.length > 0) parts.push(`Not in it: ${k.absent.map(upper).join(', ')}.`);
  return parts.length > 0 ? parts.join(' ') : 'Nothing known yet.';
}

/** "1 right spot, 2 in the word", leaving out zeros. */
export function tally(colors: readonly TileColor[]): string {
  const order: TileColor[] = ['green', 'yellow', 'grey'];
  return order
    .map((c) => [c, colors.filter((x) => x === c).length] as const)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => `${n} ${COLOR_NAME[c]}`)
    .join(', ');
}

/**
 * One turn, as the next player hears it. For example: "Sam played STOVE.
 * S in the word, T in the word, O not in the word, V right spot, E right spot."
 */
export function describeTurn(turn: Turn, names: Names): string {
  const who = names[turn.seat];
  switch (turn.kind) {
    case 'hint':
      return `${who} played ${upper(turn.word)}. ${describeColors(turn.word, turn.colors)}.`;
    case 'guess':
      return turn.correct
        ? `${who} guessed ${upper(turn.guess)}. Solved!`
        : `${who} guessed ${upper(turn.guess)}. Not it.`;
    case 'pass':
      return `${who} passed.`;
  }
}

/** "7 PM", or "5:30 AM" where midnight UTC falls on the half hour. */
function resetTime(now: Date): string {
  const reset = new Date(now);
  reset.setUTCHours(24, 0, 0, 0);
  return reset
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .replace(':00', '');
}

/** What to say when 2 Down can't take any more players for now. */
export function describeFull(kind: Full, now = new Date()): string {
  const when = kind === 'today' ? `after ${resetTime(now)}` : 'later';
  return `2 Down is full right now. Try again ${when}.`;
}

/** Why the last request failed, if 2 Down is full, or else `otherwise`. */
export const unlessFull = (otherwise: string) =>
  full.value ? describeFull(full.value) : otherwise;

const CHECK_CONNECTION = 'Check your connection and try again.';

/** What to do when something couldn't be reached. */
export const tryAgain = () => unlessFull(CHECK_CONNECTION);

/** What to do about a request that failed, to follow "Couldn’t join." or the like. */
export function whatNext(error: unknown): string {
  if (error instanceof ApiError && error.full) return describeFull(error.full);
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 429) return 'That was a lot of tries. Wait a minute, then try again.';
  if (status === 409) return 'This phone is on too many teams. Leave one first.';
  if (status === 401) return 'This phone is no longer on that team.';
  if (status >= 500) return 'Something went wrong on our end. Try again in a minute.';
  return CHECK_CONNECTION;
}

/** "Sam’s HARE placed 3 letters and found 1 more." `whose` is "Sam’s" or "Your"; with `answer`, "Sam’s HARE for HARVEST placed…". */
export function describeBestHint(
  { hint, placed, found }: Omit<BestHint, 'steps'>,
  whose: string,
  answer?: string,
): string {
  const letters = (n: number) => `${n} ${n === 1 ? 'letter' : 'letters'}`;
  const did =
    placed === 0
      ? `found ${letters(found)}`
      : `placed ${letters(placed)}${found > 0 ? ` and found ${found} more` : ''}`;
  const about = answer ? ` for ${upper(answer)}` : '';
  return `${whose} ${upper(hint.word)}${about} ${did}.`;
}

/** A plain sentence for a move the rules refused. */
export function describeError(
  error: RefusalReason | 'network' | 'offline',
  detail: string | undefined,
  context: { partner: string; length: number },
): string {
  const word = detail ? upper(detail) : 'That';
  switch (error) {
    case 'too-short':
      return `A hint needs at least ${MIN_HINT_LENGTH} letters.`;
    case 'not-in-hand':
      return `You don’t have enough ${word}’s.`;
    case 'not-a-word':
      return `${word} isn’t in the word list.`;
    case 'gives-away-secret':
      return `${word} gives away ${context.partner}’s word. Try another.`;
    case 'already-played':
      return `You already played ${word}.`;
    case 'partner-solved':
      return `${context.partner} has solved, so hints won’t help now. Guess or pass.`;
    case 'already-solved':
      return 'You’ve already solved your word.';
    case 'wrong-length':
      return `Your word has ${context.length} letters.`;
    case 'already-guessed':
      return `You already guessed ${word}.`;
    case 'partners-word':
      return `That’s ${context.partner}’s word. Yours is still hidden.`;
    case 'cannot-pass':
      return 'You can pass once one of you has solved.';
    case 'not-your-turn':
      return 'It’s not your turn.';
    case 'game-over':
      return 'This game is over.';
    case 'network':
      return `Couldn’t reach the word list. ${tryAgain()}`;
    case 'offline':
      return NOT_CONNECTED;
    case 'stale':
      return 'That turn was already played.';
    case 'already-asked':
      return 'You’ve already asked.';
    case 'waiting-for-partner':
      return `${context.partner} hasn’t joined yet.`;
    case 'too-fast':
      return 'That was a lot at once. Wait a minute, then try again.';
    case 'bad-message':
      return 'Something went wrong. Try again.';
  }
}

/** Whether the game is finished: solved, or the words revealed. */
export function isOver(view: PlayerView | null | undefined): boolean {
  return !!view && (view.status === 'won' || view.gaveUp);
}
