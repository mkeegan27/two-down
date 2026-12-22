import { readFileSync } from 'node:fs';
import { applyMove, currentSeat, secretFor } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { knowledge } from './knowledge';
import { showSoloWord, SOLO_PUZZLE, soloStep, startSoloGame, withTurnFor, YOU } from './solo';

const data = (name: string) =>
  readFileSync(new URL(`../../../../data/${name}`, import.meta.url), 'utf8');
const lexicon = { isWord: () => true };

describe('the solo round', () => {
  it('uses words no daily or practice puzzle can', () => {
    // Compared as true or false, so a failure never prints a puzzle.
    for (const { word } of SOLO_PUZZLE.words) {
      for (const file of ['bank.json', 'schedule.json', 'practice.json']) {
        expect(data(file).includes(`"${word}"`), `${word} in ${file}`).toBe(false);
      }
    }
  });

  it('opens on real words the partner could spell', () => {
    const dictionary = new Set(data('dictionary.txt').split('\n'));
    const state = startSoloGame();
    expect(state.turns).toHaveLength(2);
    for (const turn of state.turns) {
      expect(turn.kind === 'hint' && dictionary.has(turn.word)).toBe(true);
    }
    for (const { word } of SOLO_PUZZLE.words) expect(dictionary.has(word)).toBe(true);
  });

  it('gives enough away to leave only one word', () => {
    const { turns, puzzle } = startSoloGame();
    const hints = turns.filter((t) => t.kind === 'hint');
    const { known, elsewhere, absent } = knowledge(secretFor(puzzle, YOU).word.length, hints);
    const fits = data('dictionary.txt')
      .split('\n')
      .filter(
        (w) =>
          w.length === known.length &&
          known.every((l, i) => l === null || w[i] === l) &&
          elsewhere.every((l) => w.includes(l)) &&
          absent.every((l) => !w.includes(l)),
      );
    expect(fits).toEqual([secretFor(puzzle, YOU).word]);
  });

  it('goes guess, hint, done, and it is always your move', () => {
    let state = startSoloGame();
    const play = (move: Parameters<typeof applyMove>[2]) => {
      expect(currentSeat(state)).toBe(YOU);
      const result = applyMove(state, YOU, move, lexicon);
      if (!result.ok) throw new Error(result.error);
      state = withTurnFor(result.state, YOU);
    };
    expect(soloStep(state)).toBe('guess');
    play({ kind: 'guess', word: 'panicky' });
    expect(soloStep(state)).toBe('guess');
    play({ kind: 'guess', word: secretFor(state.puzzle, YOU).word });
    expect(soloStep(state)).toBe('hint');
    play({ kind: 'hint', word: 'coast' });
    expect(soloStep(state)).toBe('done');
  });

  it('moves on to the hint when the word is shown', () => {
    const state = showSoloWord(startSoloGame());
    expect(soloStep(state)).toBe('hint');
    expect(currentSeat(state)).toBe(YOU);
  });
});
