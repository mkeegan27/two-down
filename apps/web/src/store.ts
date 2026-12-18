/**
 * App state, in Preact Signals. Components read these and call the actions
 * below; nothing else changes state.
 *
 * The one-phone game: two players pass a single phone. Between turns a
 * hand-off screen covers everything private, so neither sees the other's
 * tiles or the word being clued for them.
 */

import { computed, signal } from '@preact/signals';
import {
  applyMove,
  canPass,
  currentSeat,
  gameStatus,
  localToday,
  newGame,
  partnerOf,
  puzzleNumber,
  secretFor,
  type GameState,
  type Move,
  type MoveError,
  type Seat,
} from '@two-down/game';
import { checkWords, fetchPuzzle } from './lib/api';
import * as compose from './lib/compose';
import { describeError, describeTurn, upper, type Names } from './lib/describe';
import { clearGame, loadGame, loadNames, saveGame, saveNames } from './lib/storage';

export type Screen = 'start' | 'setup' | 'handoff' | 'turn' | 'results';

export const today = localToday();

const DEFAULT_NAMES: Names = { 1: 'Player 1', 2: 'Player 2' };

// Playtesting: keep going past the 9-turn cap and count the real total, as the
// ruleset asks. The cap is still shown so you can see when you've gone over.
const MAX_TURNS: number | null = null;

export const screen = signal<Screen>('start');
export const names = signal<Names>(loadNames() ?? DEFAULT_NAMES);
export const game = signal<GameState | null>(loadGame(today)?.state ?? null);
export const gaveUp = signal(loadGame(today)?.gaveUp ?? false);
/** The hint being spelled this turn. */
export const draft = signal<compose.Draft>([]);
/** A plain-language note under the board: why a move was refused, or what went wrong. */
export const notice = signal<string | null>(null);
/** Which control the notice is about, so it shows next to that control. */
export const noticeAbout = signal<'hint' | 'guess'>('hint');
/** Text for the polite live region. Set it to announce; it's read once. */
export const announcement = signal('');
export const busy = signal(false);

export const status = computed(() => (game.value ? gameStatus(game.value) : null));
export const over = computed(() => status.value === 'won' || gaveUp.value);
export const seat = computed<Seat>(() => (game.value ? currentSeat(game.value) : 1));
export const partner = computed<Seat>(() => partnerOf(seat.value));
export const lastTurn = computed(() => game.value?.turns.at(-1) ?? null);

/** Announces `text` in the live region, even if it's the same as last time. */
export function announce(text: string): void {
  announcement.value = '';
  queueMicrotask(() => {
    announcement.value = text;
  });
}

function save(): void {
  const g = game.value;
  if (g) saveGame({ version: 1, date: today, state: g, gaveUp: gaveUp.value });
}

/** Seat 1 goes first on odd-numbered puzzles and seat 2 on even ones, so it alternates daily. */
export function firstSeatToday(): Seat {
  return (puzzleNumber(today)?.number ?? 1) % 2 === 1 ? 1 : 2;
}

// Navigation.

export function play(): void {
  notice.value = null;
  if (!game.value) screen.value = 'setup';
  else if (over.value) screen.value = 'results';
  else screen.value = 'handoff';
}

export function goToStart(): void {
  screen.value = 'start';
}

export async function startGame(chosen: Names): Promise<void> {
  const clean: Names = {
    1: chosen[1].trim() || DEFAULT_NAMES[1],
    2: chosen[2].trim() || DEFAULT_NAMES[2],
  };
  names.value = clean;
  saveNames(clean);
  busy.value = true;
  notice.value = null;
  try {
    const puzzle = await fetchPuzzle(today);
    game.value = newGame(puzzle, { firstSeat: firstSeatToday(), maxTurns: MAX_TURNS });
    gaveUp.value = false;
    save();
    screen.value = 'handoff';
  } catch {
    notice.value = 'Couldn’t load today’s puzzle. Check your connection and try again.';
  } finally {
    busy.value = false;
  }
}

/** The next player has the phone: show their turn. */
export function beginTurn(): void {
  draft.value = [];
  notice.value = null;
  screen.value = 'turn';
  const turn = lastTurn.value;
  announce(
    turn ? `${describeTurn(turn, names.value)} Your turn.` : 'Your turn. The board is empty.',
  );
}

export function giveUp(): void {
  gaveUp.value = true;
  save();
  screen.value = 'results';
}

/** Throws away today's game, for playing it again while testing. */
export function restart(): void {
  clearGame(today);
  game.value = null;
  gaveUp.value = false;
  screen.value = 'setup';
}

// Spelling a hint.

function hand(): string[] {
  return game.value?.hands[seat.value] ?? [];
}

/** Adds a letter from the hand, from tile `slot` when one was tapped. */
export function addLetter(letter: string, slot?: number): void {
  const next = compose.addLetter(hand(), draft.value, letter.toLowerCase(), slot);
  if (!next) {
    announce(`No ${upper(letter)} left in your tiles.`);
    return;
  }
  draft.value = next;
  notice.value = null;
  announce(`${upper(letter)}. ${upper(compose.draftWord(next))}.`);
}

export function removeLetter(): void {
  const last = draft.value.at(-1);
  if (!last) return;
  draft.value = compose.removeLast(draft.value);
  notice.value = null;
  const left = compose.draftWord(draft.value);
  announce(
    left ? `${upper(last.letter)} removed. ${upper(left)}.` : `${upper(last.letter)} removed.`,
  );
}

export function clearDraft(): void {
  draft.value = [];
  notice.value = null;
  announce('Hint cleared.');
}

// Moves.

function refuse(error: MoveError | 'network', detail?: string): void {
  const g = game.value;
  const length = g ? secretFor(g.puzzle, seat.value).word.length : 0;
  notice.value = describeError(error, detail, { partner: names.value[partner.value], length });
  announce(notice.value);
}

async function submit(move: Move, words: string[]): Promise<void> {
  const g = game.value;
  if (!g || busy.value) return;
  noticeAbout.value = move.kind === 'guess' ? 'guess' : 'hint';
  busy.value = true;
  notice.value = null;
  try {
    const lexicon = words.length > 0 ? await checkWords(words) : { isWord: () => false };
    const result = applyMove(g, seat.value, move, lexicon);
    if (!result.ok) {
      refuse(result.error, result.detail);
      return;
    }
    game.value = result.state;
    draft.value = [];
    save();
    screen.value = gameStatus(result.state) === 'won' ? 'results' : 'handoff';
  } catch {
    refuse('network');
  } finally {
    busy.value = false;
  }
}

export async function playHint(): Promise<void> {
  const word = compose.draftWord(draft.value);
  if (word.length === 0) {
    noticeAbout.value = 'hint';
    refuse('too-short');
    return;
  }
  await submit({ kind: 'hint', word }, [word]);
}

export async function guess(raw: string): Promise<boolean> {
  const g = game.value;
  if (!g) return false;
  const word = raw.trim().toLowerCase();
  const secret = secretFor(g.puzzle, seat.value).word;
  if (!/^[a-z]+$/.test(word) || word.length !== secret.length) {
    noticeAbout.value = 'guess';
    refuse('wrong-length');
    return false;
  }
  const before = g.turns.length;
  await submit({ kind: 'guess', word }, word === secret ? [] : [word]);
  return (game.value?.turns.length ?? 0) > before;
}

export async function pass(): Promise<void> {
  const g = game.value;
  if (!g || !canPass(g, seat.value)) return;
  await submit({ kind: 'pass' }, []);
}
