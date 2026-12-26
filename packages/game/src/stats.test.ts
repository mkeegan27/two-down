import { describe, expect, it } from 'vitest';
import type { Progress, Turn } from './game';
import type { Seat } from './index';
import { summarize, teamStats, type GameSummary } from './stats';

/** Seat 1 solves DOLPHIN, seat 2 solves HARVEST, as in the sample game. */
const WON: Turn[] = [
  { kind: 'hint', seat: 1, word: 'hare', colors: ['green', 'green', 'green', 'yellow'] },
  { kind: 'hint', seat: 2, word: 'hold', colors: ['yellow', 'green', 'green', 'yellow'] },
  { kind: 'guess', seat: 1, guess: 'dolphon', correct: false },
  { kind: 'guess', seat: 2, guess: 'harvest', correct: true },
  { kind: 'guess', seat: 1, guess: 'dolphin', correct: true },
];

const progress = (turns: Turn[], maxTurns: number | null = null): Progress => ({
  firstSeat: 1,
  maxTurns,
  turns,
  solved: {
    1: turns.some((t) => t.kind === 'guess' && t.seat === 1 && t.correct),
    2: turns.some((t) => t.kind === 'guess' && t.seat === 2 && t.correct),
  },
});

/** A summary for `date`, won in `turns` unless `result` says otherwise. */
function game(date: string, turns: number, result: GameSummary['result'] = 'won'): GameSummary {
  const won = result === 'won';
  return {
    date,
    result,
    turns,
    solvedOn: { 1: won ? turns : null, 2: won ? turns - 1 : turns },
    misses: { 1: 0, 2: 1 },
    hints: { 1: 2, 2: 2 },
  };
}

describe('summarize', () => {
  it('waits for the game to end', () => {
    expect(summarize('2026-12-18', progress(WON.slice(0, 4)), false, 7)).toBeNull();
  });

  it('counts turns, solves, misses and hints for each seat', () => {
    expect(summarize('2026-12-18', progress(WON), false, 7)).toEqual({
      date: '2026-12-18',
      result: 'won',
      turns: 5,
      solvedOn: { 1: 5, 2: 4 },
      misses: { 1: 1, 2: 0 },
      hints: { 1: 1, 2: 1 },
      best: { seat: 1, steps: 7 },
      length: 7,
    });
  });

  it('gives nobody the best hint when no hint told anything', () => {
    const turns: Turn[] = [
      { kind: 'hint', seat: 1, word: 'coo', colors: ['grey', 'grey', 'grey'] },
      ...WON.slice(3),
    ];
    expect(summarize('2026-12-18', progress(turns), false, 7)?.best).toBeNull();
  });

  it('leaves passes out of the turns, and out of the turn each word was solved on', () => {
    const turns: Turn[] = [...WON.slice(0, 4), { kind: 'pass', seat: 1 }];
    turns.push({ kind: 'hint', seat: 2, word: 'hold', colors: [] }, ...WON.slice(4));
    expect(summarize('2026-12-18', progress(turns), false, 7)).toMatchObject({
      turns: 6,
      solvedOn: { 1: 6, 2: 4 },
    });
  });

  it('records a reveal, keeping the word that was solved', () => {
    const summary = summarize('2026-12-18', progress(WON.slice(0, 4)), true, 7);
    expect(summary).toMatchObject({ result: 'revealed', turns: 4, solvedOn: { 1: null, 2: 4 } });
  });

  it('records a game lost at the cap', () => {
    expect(summarize('2026-12-18', progress(WON.slice(0, 3), 3), false, 7)?.result).toBe('lost');
  });

  it('never holds a letter of the puzzle', () => {
    expect(JSON.stringify(summarize('2026-12-18', progress(WON), false, 7))).not.toMatch(
      /hare|hold|dolph|harvest/i,
    );
  });
});

describe('teamStats', () => {
  it('starts empty', () => {
    const stats = teamStats([], '2026-12-20');
    expect(stats.pair).toMatchObject({ played: 0, won: 0, streak: 0, averageTurns: null });
    expect(stats.players[1]).toEqual({
      played: 0,
      solved: 0,
      averageSolvedOn: null,
      solvedOn: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      firstTry: 0,
      bestHints: 0,
      oneHintSolves: 0,
    });
    expect(stats.latest).toBeNull();
    expect(stats.bestHintOn).toBeNull();
  });

  it('totals the pair, with a chart of turns to solve', () => {
    const games = [game('2026-12-18', 6), game('2026-12-19', 8), game('2026-12-20', 6)];
    const { pair } = teamStats(games, '2026-12-20');
    expect(pair).toMatchObject({ played: 3, won: 3, averageTurns: 20 / 3 });
    expect(pair.distribution).toEqual([0, 0, 0, 0, 0, 2, 0, 1, 0, 0]);
  });

  it('puts wins past the cap in the last bar, and leaves losses off the chart', () => {
    const { pair } = teamStats(
      [game('2026-12-18', 12), game('2026-12-19', 5, 'revealed')],
      '2026-12-19',
    );
    expect(pair.distribution.at(-1)).toBe(1);
    expect(pair.distribution.reduce((a, b) => a + b)).toBe(1);
    expect(pair.won).toBe(1);
  });

  it('keeps a streak alive until today is played', () => {
    const games = [game('2026-12-18', 6), game('2026-12-19', 7)];
    expect(teamStats(games, '2026-12-19').pair.streak).toBe(2);
    expect(teamStats(games, '2026-12-20').pair.streak).toBe(2);
    expect(teamStats(games, '2026-12-21').pair.streak).toBe(0);
  });

  it('breaks a streak on a reveal or a missed day, and remembers the longest', () => {
    const games = [
      game('2026-12-18', 6),
      game('2026-12-19', 6),
      game('2026-12-20', 6),
      game('2026-12-21', 9, 'revealed'),
      game('2026-12-22', 6),
      game('2026-12-24', 6),
    ];
    const { pair } = teamStats(games, '2026-12-24');
    expect(pair).toMatchObject({ streak: 1, longestStreak: 3, played: 6, won: 5 });
  });

  it('gives each player their own solves', () => {
    const games = [game('2026-12-18', 6), game('2026-12-19', 8, 'revealed')];
    const { players, latest } = teamStats(games, '2026-12-19');
    expect(players[1]).toMatchObject({ played: 2, solved: 1, averageSolvedOn: 6, firstTry: 1 });
    expect(players[2]).toMatchObject({ played: 2, solved: 2, averageSolvedOn: 6.5, firstTry: 0 });
    expect(latest?.date).toBe('2026-12-19');
  });
});

describe('turns to solve', () => {
  it('counts the turn each player solved on, with any past the cap last', () => {
    const games = [game('2026-12-18', 6), game('2026-12-19', 6), game('2026-12-20', 14)];
    const { players } = teamStats(games, '2026-12-20');
    expect(players[1].solvedOn).toEqual([0, 0, 0, 0, 0, 2, 0, 0, 0, 1]);
    expect(players[2].solvedOn).toEqual([0, 0, 0, 0, 2, 0, 0, 0, 0, 1]);
  });

  it('counts a word solved in a game the pair didn’t win, for whoever solved it', () => {
    const { players } = teamStats([game('2026-12-18', 8, 'revealed')], '2026-12-18');
    expect(players[1].solvedOn.every((count) => count === 0)).toBe(true);
    expect(players[2].solvedOn[7]).toBe(1);
  });
});

describe('hints', () => {
  const best = (date: string, seat: Seat, steps: number): GameSummary => ({
    ...game(date, 6),
    best: { seat, steps },
  });

  it('counts each player’s best hints, skipping games from before they were kept', () => {
    const games = [
      game('2026-12-17', 6),
      best('2026-12-18', 1, 4),
      best('2026-12-19', 2, 7),
      best('2026-12-20', 1, 7),
      { ...game('2026-12-21', 6), best: null },
    ];
    const { players, bestHintOn } = teamStats(games, '2026-12-21');
    expect(players[1].bestHints).toBe(2);
    expect(players[2].bestHints).toBe(1);
    // The 20th's told as much, but the 19th's was first.
    expect(bestHintOn).toBe('2026-12-19');
  });

  it('counts a one-hint solve for whoever solved, not for a word left unsolved', () => {
    const games: GameSummary[] = [
      { ...game('2026-12-18', 6), hints: { 1: 1, 2: 2 } },
      { ...game('2026-12-19', 6), hints: { 1: 1, 2: 1 }, solvedOn: { 1: null, 2: 4 } },
      { ...game('2026-12-20', 6), hints: { 1: 0, 2: 3 } },
    ];
    const { players } = teamStats(games, '2026-12-20');
    // Seat 1 had one hint on the 19th, but didn't solve.
    expect(players[1].oneHintSolves).toBe(0);
    expect(players[2].oneHintSolves).toBe(2);
  });
});

describe('games that finish late', () => {
  it('counts a game for its own day, in whatever order games finish', () => {
    // The 19th's game was finished after the 20th's.
    const games = [game('2026-12-18', 6), game('2026-12-20', 7), game('2026-12-19', 8)];
    const { pair, latest } = teamStats(games, '2026-12-20');
    expect(pair).toMatchObject({ streak: 3, longestStreak: 3 });
    expect(latest?.date).toBe('2026-12-20');
  });

  it('keeps a win a win, even if the words were then revealed', () => {
    expect(summarize('2026-12-18', progress(WON), true, 7)?.result).toBe('won');
  });
});
