import { type GameState, type Puzzle, newGame } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { SAMPLE } from '../../e2e/sample';
import { toCount, type BotGame } from './bot';

const HINT = (seat: 1 | 2) => ({ kind: 'hint' as const, seat, word: 'hare', colors: [] });
const RIGHT = (seat: 1 | 2) => ({ kind: 'guess' as const, seat, guess: 'x', correct: true });

function game(turns: GameState['turns'], gaveUp = false): BotGame {
  const fresh = newGame({ words: SAMPLE.words } as unknown as Puzzle, {
    firstSeat: 2,
    maxTurns: null,
  });
  const solved = (seat: 1 | 2) => turns.some((t) => t.kind === 'guess' && t.seat === seat);
  return { n: 1, state: { ...fresh, turns, solved: { 1: solved(1), 2: solved(2) } }, gaveUp };
}

describe('toCount', () => {
  it('counts a game from your first move, and only once', () => {
    expect(toCount(game([]), game([HINT(2)]))).toBeNull();
    expect(toCount(game([HINT(2)]), game([HINT(2), HINT(1)]))).toEqual({
      started: true,
      over: null,
    });
    expect(toCount(game([HINT(1)]), game([HINT(1), HINT(2)]))).toBeNull();
  });

  it('counts how it ended', () => {
    const last = [HINT(2), RIGHT(1)];
    expect(toCount(game(last), game([...last, RIGHT(2)]))).toEqual({
      started: false,
      over: { won: true, turns: 3 },
    });
    expect(toCount(game(last), game(last, true))).toEqual({
      started: false,
      over: { won: false, turns: 2 },
    });
  });

  it('leaves out one given up before you moved', () => {
    expect(toCount(game([HINT(2)]), game([HINT(2)], true))).toBeNull();
  });
});
