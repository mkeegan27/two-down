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
/** The guess being typed this turn, lowercase. */
export const guessDraft = signal('');
/** Which word the keyboard is typing into: the partner's (a hint) or your own (a guess). */
export const mode = signal<'hint' | 'guess'>('hint');
/** A short line above the keys: why a move was refused, or what went wrong. */
export const notice = signal<string | null>(null);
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
  if (g) saveGame({ date: today, state: g, gaveUp: gaveUp.value });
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
  guessDraft.value = '';
  notice.value = null;
  mode.value = canHint() ? 'hint' : 'guess';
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

/** Hints only help while the partner is still solving. */
export function canHint(): boolean {
  const g = game.value;
  return g !== null && !g.solved[partner.value];
}

/** Whether you still have your own word to guess. */
export function canGuess(): boolean {
  const g = game.value;
  return g !== null && !g.solved[seat.value];
}

export function setMode(next: 'hint' | 'guess'): void {
  if (next === mode.value) return;
  if (next === 'hint' ? !canHint() : !canGuess()) return;
  mode.value = next;
  notice.value = null;
  announce(next === 'hint' ? `Hint for ${names.value[partner.value]}.` : 'Guess your word.');
}

function hand(): string[] {
  return game.value?.hands[seat.value] ?? [];
}

/** Adds a letter from the hand, from tile `slot` when one was tapped. */
export function addLetter(letter: string, slot?: number): void {
  const g = game.value;
  const room = g ? secretFor(g.puzzle, partner.value).word.length : 0;
  if (draft.value.length >= room) {
    announce(
      `A hint can be at most ${room} letters, as long as ${names.value[partner.value]}’s word.`,
    );
    return;
  }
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

// Typing a guess.

function secretLength(): number {
  const g = game.value;
  return g ? secretFor(g.puzzle, seat.value).word.length : 0;
}

export function addGuessLetter(letter: string): void {
  if (guessDraft.value.length >= secretLength()) return;
  guessDraft.value += letter.toLowerCase();
  notice.value = null;
  announce(`${upper(letter)}. ${upper(guessDraft.value)}.`);
}

export function removeGuessLetter(): void {
  const last = guessDraft.value.at(-1);
  if (!last) return;
  guessDraft.value = guessDraft.value.slice(0, -1);
  notice.value = null;
  const left = guessDraft.value;
  announce(left ? `${upper(last)} removed. ${upper(left)}.` : `${upper(last)} removed.`);
}

export function clearGuess(): void {
  guessDraft.value = '';
  notice.value = null;
  announce('Guess cleared.');
}

// Whichever word the keyboard is on.

export function typeLetter(letter: string): void {
  if (mode.value === 'hint') addLetter(letter);
  else addGuessLetter(letter);
}

export function backspace(): void {
  if (mode.value === 'hint') removeLetter();
  else removeGuessLetter();
}

export function submitMode(): void {
  if (mode.value === 'hint') void playHint();
  else void guess(guessDraft.value);
}

// Moves.

function refuse(error: MoveError | 'network', detail?: string): void {
  notice.value = describeError(error, detail, {
    partner: names.value[partner.value],
    length: secretLength(),
  });
  announce(notice.value);
}

async function submit(move: Move, words: string[]): Promise<void> {
  const g = game.value;
  if (!g || busy.value) return;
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
    guessDraft.value = '';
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
