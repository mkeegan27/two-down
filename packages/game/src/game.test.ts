import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameState, Lexicon, Move, Puzzle } from './game';
import { applyMove, currentSeat, gameStatus, newGame, turnsTaken } from './game';
import type { Seat } from './index';
import { MAX_TURNS } from './index';

const words = new Set(
  readFileSync(new URL('../../../data/dictionary.txt', import.meta.url), 'utf8').split('\n'),
);
const lexicon: Lexicon = { isWord: (w) => words.has(w) };

/**
 * The sample game. Maya (seat 1) solves HARVEST and holds
 * DOLPHIN + EARS; her partner (seat 2) solves DOLPHIN and holds HARVEST + OUNC.
 */
const sample: Puzzle = {
  words: [
    { word: 'harvest', decoys: 'ounc' },
    { word: 'dolphin', decoys: 'ears' },
  ],
};

const hint = (word: string): Move => ({ kind: 'hint', word });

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
        ? t.colors.map((c) => square[c]).join('')
        : t.kind === 'guess'
          ? t.correct
            ? '✅'
            : '❌'
          : '➖';
    return `${dot[t.seat]} ${marks}`;
  });
}

describe('the HARVEST / DOLPHIN sample game', () => {
  it('replays to a 5-turn win with the right colors', () => {
    let s = newGame(sample, { firstSeat: 2 });
    expect(s.hands[1].join('')).toBe('adehilnoprs');
    expect(s.hands[2].join('')).toBe('acehnorstuv');

    s = play(s, 2, hint('hare'));
    s = play(s, 1, hint('hold'));
    s = play(s, 2, hint('stove'));
    s = play(s, 1, { kind: 'guess', word: 'HARVEST' });
    expect(s.solved).toEqual({ 1: true, 2: false });
    expect(gameStatus(s)).toBe('playing');
    s = play(s, 2, { kind: 'guess', word: 'dolphin' });

    expect(gameStatus(s)).toBe('won');
    expect(s.turns).toHaveLength(5);
    // The hint colors, with every letter of each hint colored.
    expect(emoji(s)).toEqual(['🟣 🟩🟩🟩🟨', '🔵 🟨🟩🟩🟨', '🟣 🟨🟨⬜🟩🟩', '🔵 ✅', '🟣 ✅']);
  });

  it('never uses tiles up', () => {
    let s = newGame(sample, { firstSeat: 2 });
    s = play(s, 2, hint('hare'));
    expect(s.hands[2].join('')).toBe('acehnorstuv');
    s = play(s, 1, hint('hold'));
    // Sam can spell HARE's letters again in another word.
    s = play(s, 2, hint('shave'));
    expect(s.turns).toHaveLength(3);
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
    s = play(s, 1, hint('hold'));
    expect(currentSeat(s)).toBe(2);
  });

  it('only spells hints from the hand, each tile once per word', () => {
    // Seat 1 holds one D and no T.
    const s = start();
    expect(applyMove(s, 1, hint('dad'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-in-hand',
      detail: 'd',
    });
    expect(applyMove(s, 1, hint('toad'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-in-hand',
      detail: 't',
    });
  });

  it('needs a hint of at least three letters', () => {
    expect(applyMove(start(), 1, hint('ad'), lexicon)).toEqual({ ok: false, error: 'too-short' });
  });

  it('rejects words not in the dictionary', () => {
    expect(applyMove(start(), 1, hint('hdlo'), lexicon)).toMatchObject({
      ok: false,
      error: 'not-a-word',
      detail: 'hdlo',
    });
  });

  it('turns away a hint the player already gave', () => {
    let s = play(start(), 1, hint('hold'));
    s = play(s, 2, { kind: 'guess', word: 'dolmens' });
    expect(applyMove(s, 1, hint('HOLD'), lexicon)).toMatchObject({ error: 'already-played' });
  });

  it("rejects a hint that spells out the partner's secret", () => {
    const s = start();
    // Seat 2 holds HARVEST's letters; seat 1 holds DOLPHIN's.
    expect(applyMove(s, 1, hint('dolphins'), lexicon)).toEqual({
      ok: false,
      error: 'gives-away-secret',
      detail: 'dolphins',
    });
    const s2 = newGame(sample, { firstSeat: 2 });
    expect(applyMove(s2, 2, hint('harvest'), lexicon)).toMatchObject({
      error: 'gives-away-secret',
    });
  });

  it('spends a turn on a wrong guess and says nothing about it', () => {
    const s = play(start(), 1, { kind: 'guess', word: 'hardest' });
    expect(s.turns).toEqual([{ kind: 'guess', seat: 1, guess: 'hardest', correct: false }]);
    expect(s.solved).toEqual({ 1: false, 2: false });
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

  it('refuses the partner’s word as a guess, since the miss would show it to them', () => {
    const s = start();
    for (const word of ['dolphin', ' DOLPHIN ']) {
      expect(applyMove(s, 1, { kind: 'guess', word }, lexicon)).toEqual({
        ok: false,
        error: 'partners-word',
      });
    }
    expect(currentSeat(s)).toBe(1);
    expect(turnsTaken(s.turns)).toBe(0);
  });

  it('after a solve, the solver hints and the other guesses or passes', () => {
    let s = play(start(), 1, { kind: 'guess', word: 'harvest' });
    expect(applyMove(s, 2, hint('hare'), lexicon)).toEqual({
      ok: false,
      error: 'partner-solved',
    });
    s = play(s, 2, { kind: 'pass' });
    expect(applyMove(s, 1, { kind: 'guess', word: 'harvest' }, lexicon)).toEqual({
      ok: false,
      error: 'already-solved',
    });
    s = play(s, 1, hint('hold'));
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

  it('never counts a pass, so waiting for a hint can’t lose the game', () => {
    let s = missUntil(newGame(sample), MAX_TURNS - 3);
    s = play(s, 1, { kind: 'guess', word: 'harvest' });
    s = play(s, 2, { kind: 'pass' });
    s = play(s, 1, hint('hold'));
    for (let i = 0; i < 4; i++) s = play(s, currentSeat(s), { kind: 'pass' });
    expect(turnsTaken(s.turns)).toBe(MAX_TURNS - 1);
    expect(gameStatus(s)).toBe('playing');
    expect(gameStatus(play(s, 2, { kind: 'guess', word: 'dolphin' }))).toBe('won');
    expect(gameStatus(play(s, 2, { kind: 'guess', word: 'dormant' }))).toBe('lost');
  });

  it('plays on past the cap when there is none', () => {
    const s = missUntil(newGame(sample, { maxTurns: null }), MAX_TURNS + 1);
    expect(gameStatus(s)).toBe('playing');
  });
});

describe('odd but legal games', () => {
  it('takes a hint longer than the secret', () => {
    const [word, decoys] = ['harvest', 'ounc'];
    const long = [...words].find((w) => {
      if (w.length < 8 || w.includes(word)) return false;
      const left = Array.from(word + decoys);
      return Array.from(w).every((l) => left.includes(l) && left.splice(left.indexOf(l), 1));
    });
    const s = play(newGame(sample, { firstSeat: 2 }), 2, hint(long ?? ''));
    expect(s.turns[0]).toMatchObject({ kind: 'hint', word: long });
    expect(s.turns[0]?.kind === 'hint' && s.turns[0].colors).toHaveLength(long?.length ?? 0);
  });

  it('lets both players use the same word, as a hint or a miss', () => {
    // SHORE can be spelled from either hand.
    let s = play(newGame(sample), 1, hint('shore'));
    s = play(s, 2, hint('shore'));
    s = play(s, 1, { kind: 'guess', word: 'dormant' });
    s = play(s, 2, { kind: 'guess', word: 'dormant' });
    expect(s.turns).toHaveLength(4);
  });

  it('can be won in two turns, with no hints at all', () => {
    let s = play(newGame(sample), 1, { kind: 'guess', word: 'harvest' });
    s = play(s, 2, { kind: 'guess', word: 'dolphin' });
    expect(gameStatus(s)).toBe('won');
  });

  it('lets both players pass for as long as they like after a solve', () => {
    let s = play(newGame(sample, { maxTurns: null }), 1, { kind: 'guess', word: 'harvest' });
    for (let i = 0; i < 12; i++) s = play(s, currentSeat(s), { kind: 'pass' });
    expect(gameStatus(s)).toBe('playing');
    const won = play(s, 2, { kind: 'guess', word: 'dolphin' });
    expect(won.turns).toHaveLength(14);
    expect(turnsTaken(won.turns)).toBe(2);
  });

  it('leaves the game as it was after a refused move', () => {
    const s = play(newGame(sample), 1, hint('hold'));
    const before = JSON.stringify(s);
    for (const word of ['', 'a', 'zzz', 'café', 'ha re', 'harvest']) {
      expect(applyMove(s, 2, hint(word), lexicon).ok, word).toBe(false);
    }
    expect(JSON.stringify(s)).toBe(before);
  });
});
