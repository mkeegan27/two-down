import { describe, expect, it } from 'vitest';
import { botMove, type KnownWord } from './bot.ts';
import {
  applyMove,
  currentSeat,
  gameStatus,
  newGame,
  type GameState,
  type Move,
  type Puzzle,
} from './game.ts';
import { setLexicon } from './lexicon.ts';
import { viewFor } from './view.ts';

const PUZZLE: Puzzle = {
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ],
};
const WORDS: KnownWord[] = [
  ...['harvest', 'service', 'monster', 'forward', 'chapter', 'dolphin', 'husband', 'mustard'],
  ...['hand', 'open', 'rain', 'land', 'shop', 'pole', 'phone', 'polish', 'dolphins', 'drain'],
  ...['oral', 'plain', 'nail', 'sold', 'spin', 'lion', 'pond', 'soap', 'dolls', 'hair', 'dish'],
].map((word) => ({ word, zipf: 4.5 }));
const lexicon = setLexicon([
  ...WORDS.map((w) => w.word),
  ...['have', 'cast', 'haste', 'north', 'crave', 'sauce', 'carve'],
]);

/** The bot is seat 2: it solves HARVEST and holds DOLPHIN. */
const BOT = 2;
const start = (firstSeat: 1 | 2 = 2) => newGame(PUZZLE, { maxTurns: null, firstSeat });
const move = (state: GameState, seed = 'a') => botMove(viewFor(state, BOT), WORDS, seed);
function play(state: GameState, seat: 1 | 2, next: Move): GameState {
  const result = applyMove(state, seat, next, lexicon);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('the bot', () => {
  it('opens with a hint it can spell, which isn’t its partner’s word', () => {
    for (const seed of 'abcdefgh') {
      const next = move(start(), seed);
      expect(next.kind).toBe('hint');
      // Refused if it's not in its tiles, or has the word in it.
      play(start(), BOT, next);
    }
  });

  it('plays the same move for the same game, and not the same in every game', () => {
    expect(move(start(), 'a')).toEqual(move(start(), 'a'));
    const openings = new Set(Array.from('abcdefghijkl', (s) => JSON.stringify(move(start(), s))));
    expect(openings.size).toBeGreaterThan(1);
  });

  it('never guesses from one hint that only says a little', () => {
    const hinted = play(start(1), 1, { kind: 'hint', word: 'cast' });
    for (const seed of 'abcdefghijklmnop') expect(move(hinted, seed).kind).toBe('hint');
  });

  it('works only from what it can see, so a different word with the same hints changes nothing', () => {
    const view = viewFor(play(start(1), 1, { kind: 'hint', word: 'cast' }), BOT);
    expect(view.words[BOT]).toBeNull();
    expect(JSON.stringify(view)).not.toContain('harvest');
  });

  it('guesses once the hints leave no doubt, and stops hinting when its partner has solved', () => {
    let state = start(1);
    for (const word of ['have', 'haste', 'crave', 'cast', 'carve']) {
      state = play(state, 1, { kind: 'hint', word });
      const next = move(state);
      if (next.kind === 'guess') {
        expect(next.word).toBe('harvest');
        break;
      }
      state = play(state, BOT, next);
      expect(word, 'took every hint there was').not.toBe('carve');
    }

    let alone = play(start(1), 1, { kind: 'guess', word: 'dolphin' });
    expect(move(alone)).toEqual({ kind: 'pass' });
    alone = play(alone, BOT, { kind: 'pass' });
    expect(move(play(alone, 1, { kind: 'hint', word: 'north' })).kind).not.toBe('hint');
  });

  it('works out a word it has nearly every letter of, whatever the day', () => {
    // Too uncommon to come to mind by themselves.
    const rare = WORDS.map(({ word }) => ({ word, zipf: 2 }));
    let state = play(start(1), 1, { kind: 'hint', word: 'carve' });
    state = play(state, BOT, { kind: 'hint', word: 'open' });
    state = play(state, 1, { kind: 'hint', word: 'haste' });
    for (const seed of 'abcdefghijklmnop') {
      expect(botMove(viewFor(state, BOT), rare, seed)).toEqual({ kind: 'guess', word: 'harvest' });
    }
  });

  it('keeps helping, or passes, after solving its own', () => {
    let state = play(start(), BOT, { kind: 'guess', word: 'harvest' });
    for (let i = 0; i < 40; i++) {
      state = play(state, 1, { kind: 'pass' });
      const next = move(state);
      expect(next.kind).not.toBe('guess');
      state = play(state, BOT, next);
      if (next.kind === 'pass') break;
    }
    expect(state.turns.at(-1)?.kind).toBe('pass');
    expect(currentSeat(state)).toBe(1);
    expect(gameStatus(state)).toBe('playing');
  });
});
