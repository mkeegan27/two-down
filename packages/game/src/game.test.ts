import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Direction } from './board';
import type { GameState, Lexicon, Move, Puzzle } from './game';
import { applyMove, currentSeat, gameStatus, newGame } from './game';
import type { Seat } from './index';
import { MAX_TURNS } from './index';

const words = new Set(
  readFileSync(new URL('../../../data/dictionary.txt', import.meta.url), 'utf8').split('\n'),
);
const lexicon: Lexicon = { isWord: (w) => words.has(w) };

/**
 * The sample game from the ruleset. Mike (seat 1) solves HARVEST and holds
 * DOLPHIN + EARS; his partner (seat 2) solves DOLPHIN and holds HARVEST + OUNC.
 */
const sample: Puzzle = {
  words: [
    { word: 'harvest', decoys: 'ounc' },
    { word: 'dolphin', decoys: 'ears' },
  ],
};

/** A hint that spells `word` from (row, col), skipping cells already filled. */
function hint(
  state: GameState,
  word: string,
  row: number,
  col: number,
  direction: Direction,
): Move {
  const tiles = Array.from(word)
    .map((letter, i) =>
      direction === 'across' ? { row, col: col + i, letter } : { row: row + i, col, letter },
    )
    .filter(({ row, col }) => state.board[row]?.[col] === null);
  return { kind: 'hint', direction, tiles };
}

function play(state: GameState, seat: Seat, move: Move): GameState {
  const result = applyMove(state, seat, move, lexicon);
  if (!result.ok) throw new Error(`${move.kind} by seat ${seat}: ${result.error}`);
  return result.state;
}

/** Emoji for each turn, as on the share card. */
function emoji(state: GameState): string[] {
  const dot = { 1: '🔵', 2: '🟣' } as const;
  const square = { green: '🟩', yellow: '🟨', grey: '⬜' } as const;
  return state.turns.map((t) => {
    const marks =
      t.kind === 'hint'
        ? t.tiles.map((tile) => square[tile.color]).join('')
        : t.kind === 'guess'
          ? t.correct
            ? '✅'
            : '❌'
          : '➖';
    return `${dot[t.seat]} ${marks}`;
  });
}

describe('the HARVEST / DOLPHIN sample game', () => {
  it('replays to a 5-turn win with the colors from the ruleset', () => {
    let s = newGame(sample, { firstSeat: 2 });
    expect(s.hands[1].join('')).toBe('adehilnoprs');
    expect(s.hands[2].join('')).toBe('acehnorstuv');

    s = play(s, 2, hint(s, 'hare', 4, 2, 'across'));
    s = play(s, 1, hint(s, 'hold', 4, 2, 'down'));
    s = play(s, 2, hint(s, 'stove', 0, 5, 'down'));
    s = play(s, 1, { kind: 'guess', word: 'HARVEST' });
    expect(s.solved).toEqual({ 1: true, 2: false });
    expect(gameStatus(s)).toBe('playing');
    s = play(s, 2, { kind: 'guess', word: 'dolphin' });

    expect(gameStatus(s)).toBe('won');
    expect(s.turns).toHaveLength(5);
    expect(emoji(s)).toEqual(['🟣 🟩🟩🟩🟨', '🔵 🟩🟩🟨', '🟣 🟨🟨⬜🟩', '🔵 ✅', '🟣 ✅']);
  });

  it('builds the final grid from the ruleset', () => {
    let s = newGame(sample, { firstSeat: 2 });
    s = play(s, 2, hint(s, 'hare', 4, 2, 'across'));
    s = play(s, 1, hint(s, 'hold', 4, 2, 'down'));
    s = play(s, 2, hint(s, 'stove', 0, 5, 'down'));

    const grid = s.board.slice(0, 8).map((row) =>
      row
        .slice(2, 6)
        .map((t) => t?.letter ?? '.')
        .join(''),
    );
    expect(grid).toEqual(['...s', '...t', '...o', '...v', 'hare', 'o...', 'l...', 'd...']);
    expect(s.board[5]?.[2]).toEqual({ letter: 'o', seat: 1, color: 'green', turn: 2 });
    // HOLD reuses the partner's H, which keeps its own color.
    expect(s.board[4]?.[2]).toEqual({ letter: 'h', seat: 2, color: 'green', turn: 1 });
    expect(s.hands[2].join('')).toBe('cnu');
    // A hint records where its word starts, even when that's a tile already down.
    expect(s.turns[1]).toMatchObject({ word: 'hold', start: { row: 4, col: 2 } });
  });
});

describe('moves', () => {
  const start = () => newGame(sample, { firstSeat: 1 });

  it('alternates turns from the first seat', () => {
    expect(currentSeat(newGame(sample, { firstSeat: 2 }))).toBe(2);
    let s = start();
    expect(currentSeat(s)).toBe(1);
    expect(applyMove(s, 2, { kind: 'guess', word: 'dolphin' }, lexicon)).toEqual({
      ok: false,
      error: 'not-your-turn',
    });
    s = play(s, 1, hint(s, 'hold', 0, 0, 'across'));
    expect(currentSeat(s)).toBe(2);
  });

  it('only plays tiles from the hand', () => {
    // Seat 1 holds one D and no T.
    const s = start();
    expect(applyMove(s, 1, hint(s, 'dad', 0, 0, 'across'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-in-hand',
    });
    expect(applyMove(s, 1, hint(s, 'toad', 0, 0, 'across'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-in-hand',
      detail: 't',
    });
  });

  it('removes played tiles from the hand', () => {
    const s = play(start(), 1, hint(start(), 'hold', 0, 0, 'across'));
    expect(s.hands[1].join('')).toBe('aeinprs');
  });

  it('rejects words not in the dictionary, crosswise too', () => {
    let s = start();
    expect(applyMove(s, 1, hint(s, 'hdlo', 0, 0, 'across'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-a-word',
      detail: 'hdlo',
    });
    s = play(s, 1, hint(s, 'hold', 0, 0, 'across'));
    // VAT under HOL makes HV, OA and LT downward.
    expect(applyMove(s, 2, hint(s, 'vat', 1, 0, 'across'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-a-word',
      detail: 'hv',
    });
  });

  it("rejects a hint that spells out the partner's secret", () => {
    const s = start();
    // Seat 2 holds HARVEST's letters; seat 1 holds DOLPHIN's.
    expect(applyMove(s, 1, hint(s, 'dolphins', 0, 0, 'across'), lexicon)).toEqual({
      ok: false,
      error: 'gives-away-secret',
      detail: 'dolphins',
    });
    const s2 = newGame(sample, { firstSeat: 2 });
    expect(applyMove(s2, 2, hint(s2, 'harvest', 0, 0, 'down'), lexicon)).toMatchObject({
      error: 'gives-away-secret',
    });
  });

  it('spends a turn on a wrong guess and says nothing about it', () => {
    const s = play(start(), 1, { kind: 'guess', word: 'hardest' });
    expect(s.turns).toEqual([{ kind: 'guess', seat: 1, guess: 'hardest', correct: false }]);
    expect(s.solved).toEqual({ 1: false, 2: false });
    expect(s.board.flat().every((t) => t === null)).toBe(true);
    expect(currentSeat(s)).toBe(2);
  });

  it('turns away guesses that would waste a turn by mistake', () => {
    let s = start();
    expect(applyMove(s, 1, { kind: 'guess', word: 'harvests' }, lexicon)).toMatchObject({
      error: 'wrong-length',
    });
    expect(applyMove(s, 1, { kind: 'guess', word: 'hxrvest' }, lexicon)).toMatchObject({
      error: 'not-a-word',
    });
    s = play(s, 1, { kind: 'guess', word: 'hardest' });
    s = play(s, 2, { kind: 'guess', word: 'dolmens' });
    expect(applyMove(s, 1, { kind: 'guess', word: 'hardest' }, lexicon)).toMatchObject({
      error: 'already-guessed',
    });
  });

  it('accepts the secret even if the dictionary lacks it', () => {
    const empty: Lexicon = { isWord: () => false };
    const result = applyMove(start(), 1, { kind: 'guess', word: 'harvest' }, empty);
    expect(result.ok && result.state.solved[1]).toBe(true);
  });

  it('after a solve, the solver hints and the other guesses or passes', () => {
    let s = play(start(), 1, { kind: 'guess', word: 'harvest' });
    expect(applyMove(s, 2, hint(s, 'hare', 0, 0, 'across'), lexicon)).toEqual({
      ok: false,
      error: 'partner-solved',
    });
    s = play(s, 2, { kind: 'pass' });
    expect(applyMove(s, 1, { kind: 'guess', word: 'harvest' }, lexicon)).toEqual({
      ok: false,
      error: 'already-solved',
    });
    s = play(s, 1, hint(s, 'hold', 0, 0, 'across'));
    s = play(s, 2, { kind: 'guess', word: 'dolphin' });
    expect(gameStatus(s)).toBe('won');
    expect(s.turns.map((t) => t.kind)).toEqual(['guess', 'pass', 'hint', 'guess']);
  });

  it('does not allow a pass while both are still solving', () => {
    expect(applyMove(start(), 1, { kind: 'pass' }, lexicon)).toEqual({
      ok: false,
      error: 'cannot-pass',
    });
  });
});

describe('the turn cap', () => {
  const misses = ['hardest', 'harness', 'harmful', 'harpoon', 'harshly'];
  const theirMisses = ['dolmens', 'doltish', 'doorman', 'dormant', 'dossier'];

  function missUntil(s: GameState, turns: number): GameState {
    for (let i = 0; s.turns.length < turns; i++) {
      const seat = currentSeat(s);
      const pool = seat === 1 ? misses : theirMisses;
      s = play(s, seat, { kind: 'guess', word: pool[Math.floor(i / 2)] ?? '' });
    }
    return s;
  }

  it(`loses when ${MAX_TURNS} turns pass without both solved`, () => {
    let s = missUntil(newGame(sample), MAX_TURNS - 1);
    expect(gameStatus(s)).toBe('playing');
    s = play(s, currentSeat(s), { kind: 'guess', word: 'harvest' });
    expect(s.turns).toHaveLength(MAX_TURNS);
    expect(gameStatus(s)).toBe('lost');
    expect(applyMove(s, currentSeat(s), { kind: 'guess', word: 'dolphin' }, lexicon)).toEqual({
      ok: false,
      error: 'game-over',
    });
  });

  it('wins on the last turn', () => {
    let s = missUntil(newGame(sample), MAX_TURNS - 2);
    s = play(s, 2, { kind: 'guess', word: 'dolphin' });
    s = play(s, 1, { kind: 'guess', word: 'harvest' });
    expect(s.turns).toHaveLength(MAX_TURNS);
    expect(gameStatus(s)).toBe('won');
  });

  it('plays on past the cap when there is none, for playtesting', () => {
    const s = missUntil(newGame(sample, { maxTurns: null }), MAX_TURNS + 1);
    expect(gameStatus(s)).toBe('playing');
  });
});
