import { describe, expect, it } from 'vitest';
import { applyMove, newGame, type GameState, type Move, type Puzzle } from './game';
import type { Seat } from './index';
import { setLexicon } from './lexicon';
import { viewFor } from './view';

// Seat 1 solves HARVEST and holds DOLPHIN + EARS; seat 2 the other way round.
const sample: Puzzle = {
  words: [
    { word: 'harvest', decoys: 'ounc' },
    { word: 'dolphin', decoys: 'ears' },
  ],
};
const lexicon = setLexicon(['hare', 'hold']);

function play(state: GameState, seat: Seat, move: Move): GameState {
  const result = applyMove(state, seat, move, lexicon);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** Every string anywhere in `value`, joined, for "does this leak?" checks. */
const text = (value: unknown) => JSON.stringify(value).toLowerCase();

describe('viewFor', () => {
  it('gives a player the word they clue and their tiles, never their own word', () => {
    const view = viewFor(newGame(sample), 1);
    expect(view.words).toEqual({ 1: null, 2: 'dolphin' });
    expect(view.hand).toEqual(Array.from('adehilnoprs'));
    expect(view.lengths).toEqual({ 1: 7, 2: 7 });
    expect(text(view)).not.toContain('harvest');
    // The partner's hand would spell it, so it isn't there either.
    expect(text(view)).not.toMatch(/"[a-z]*h[a-z]*a[a-z]*r[a-z]*v/);
    expect(view).not.toHaveProperty('hands');
    expect(view).not.toHaveProperty('puzzle');
  });

  it('gives a player their own word once they solve it', () => {
    let state = newGame(sample);
    state = play(state, 1, { kind: 'guess', word: 'harvest' });
    expect(viewFor(state, 1).words).toEqual({ 1: 'harvest', 2: 'dolphin' });
    expect(viewFor(state, 2).words).toEqual({ 1: 'harvest', 2: null });
  });

  it('shows both words once the game is over or revealed', () => {
    const state = newGame(sample);
    expect(viewFor(state, 2, true).words).toEqual({ 1: 'harvest', 2: 'dolphin' });
  });

  it('carries the turns, as both players saw them colored', () => {
    let state = newGame(sample);
    state = play(state, 1, { kind: 'hint', word: 'hold' });
    state = play(state, 2, { kind: 'hint', word: 'hare' });
    const view = viewFor(state, 1);
    expect(view.turns).toHaveLength(2);
    expect(view.status).toBe('playing');
    expect(view.turns[1]).toEqual({
      kind: 'hint',
      seat: 2,
      word: 'hare',
      colors: ['green', 'green', 'green', 'yellow'],
    });
  });
});
