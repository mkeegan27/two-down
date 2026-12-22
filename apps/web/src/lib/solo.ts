/**
 * The solo round: a taste of the game for someone who opens it alone. The
 * partner's part is written in advance. Two of their hints are already on the
 * table; you guess your word from those, then spell one hint for theirs.
 *
 * It's a real game under the real rules, on a puzzle of its own. Its words
 * aren't in the word bank, so the daily can never use them (a test checks),
 * and its decoys come from the same script as every other puzzle's.
 */

import { applyMove, newGame, type GameState, type Move, type Puzzle } from '@two-down/game';

export const SOLO_PUZZLE: Puzzle = {
  words: [
    { word: 'custard', decoys: 'enop' },
    { word: 'pancake', decoys: 'blrs' },
  ],
};

const PARTNER = 1;
/** The player's seat. */
export const YOU = 2;

const PARTNER_HINTS = ['black', 'panel'];

/**
 * The same game with `seat` to move next. Turns alternate by count, and here
 * the partner never gets one, so who went first is what gives way.
 */
export function withTurnFor(state: GameState, seat: 1 | 2): GameState {
  const even = state.turns.length % 2 === 0;
  return { ...state, firstSeat: even ? seat : seat === 1 ? 2 : 1 };
}

/** The round as you find it: the partner's hints played, and your move. */
export function startSoloGame(): GameState {
  const anyWord = { isWord: () => true };
  let state = newGame(SOLO_PUZZLE, { maxTurns: null });
  for (const word of PARTNER_HINTS) {
    const move: Move = { kind: 'hint', word };
    const result = applyMove(withTurnFor(state, PARTNER), PARTNER, move, anyWord);
    if (!result.ok) throw new Error(`Solo hint ${word}: ${result.error}`);
    state = result.state;
  }
  return withTurnFor(state, YOU);
}

/** The word shown to a player who asked for it. It's still their move: the hint. */
export function showSoloWord(state: GameState): GameState {
  return { ...state, solved: { ...state.solved, [YOU]: true } };
}

/** First your guess, then your hint, then it's over. */
export type SoloStep = 'guess' | 'hint' | 'done';

export function soloStep({ solved, turns }: Pick<GameState, 'solved' | 'turns'>): SoloStep {
  if (!solved[YOU]) return 'guess';
  return turns.some((t) => t.kind === 'hint' && t.seat === YOU) ? 'done' : 'hint';
}
