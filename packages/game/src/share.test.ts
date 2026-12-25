import { describe, expect, it } from 'vitest';
import type { Turn } from './game';
import { gameLabel, sharePlayers, shareRows, shareScore, shareText, inviteText } from './share';

/** The sample game: Sam (seat 1) solves DOLPHIN, Maya (seat 2) solves HARVEST. */
const SAMPLE: Turn[] = [
  { kind: 'hint', seat: 1, word: 'hare', colors: ['green', 'green', 'green', 'yellow'] },
  { kind: 'hint', seat: 2, word: 'hold', colors: ['yellow', 'green', 'green', 'yellow'] },
  { kind: 'guess', seat: 1, guess: 'dolphin', correct: true },
  { kind: 'guess', seat: 2, guess: 'harvest', correct: true },
];

const NAMES = { 1: 'Sam', 2: 'Maya' };
const PLAYERS = sharePlayers(NAMES, 1);

describe('sharePlayers', () => {
  it('lists the sender first, as "Me"', () => {
    expect(sharePlayers(NAMES, 2)).toEqual([
      { seat: 2, name: 'Me' },
      { seat: 1, name: 'Sam' },
    ]);
  });

  it('gives both names when one phone was shared', () => {
    expect(sharePlayers(NAMES, null)).toEqual([
      { seat: 1, name: 'Sam' },
      { seat: 2, name: 'Maya' },
    ]);
  });
});

describe('shareText', () => {
  it('draws one row per turn, with no letters', () => {
    const text = shareText({
      label: 'Test puzzle 1',
      turns: SAMPLE,
      won: true,
      maxTurns: 9,
      players: PLAYERS,
    });
    expect(text).toBe(
      [
        '2 Down · Test puzzle 1',
        '4/9',
        '🟣 Me · 🔷 Maya',
        '',
        '🟣 🟩🟩🟩🟧',
        '🔷 🟧🟩🟩🟧',
        '🟣 ✅',
        '🔷 ✅',
      ].join('\n'),
    );
    expect(text).not.toMatch(/hare|hold|dolphin|harvest/i);
  });

  it('marks a missed guess, and leaves out a pass so the rows match the score', () => {
    const turns: Turn[] = [
      { kind: 'guess', seat: 2, guess: 'harvest', correct: true },
      { kind: 'guess', seat: 1, guess: 'dolphon', correct: false },
      { kind: 'pass', seat: 2 },
      { kind: 'guess', seat: 1, guess: 'dolphin', correct: true },
    ];
    expect(
      shareText({ label: 'Test puzzle 2', turns, won: true, maxTurns: 9, players: PLAYERS }),
    ).toBe(
      ['2 Down · Test puzzle 2', '3/9', '🟣 Me · 🔷 Maya', '', '🔷 ✅', '🟣 ❌', '🟣 ✅'].join(
        '\n',
      ),
    );
  });

  it('ends with the link when given one', () => {
    const text = shareText({
      label: 'Test puzzle 1',
      turns: SAMPLE,
      won: true,
      maxTurns: 9,
      players: PLAYERS,
      url: 'https://2down.mikekeegan.com',
    });
    expect(text.split('\n').slice(-2)).toEqual(['', 'https://2down.mikekeegan.com']);
  });

  it('has no number before the first puzzle', () => {
    expect(
      shareText({ label: null, turns: [], won: false, maxTurns: 9, players: PLAYERS }),
    ).toMatch(/^2 Down\n/);
  });
});

describe('gameLabel', () => {
  it('has the day’s puzzle by its number, and other words by their date', () => {
    expect(gameLabel('2026-12-18', 7)).toBe('Test puzzle 1');
    expect(gameLabel('2026-12-20', 8)).toBe('Test puzzle 3');
    expect(gameLabel('2026-12-18', 6)).toBe('Dec 18');
    expect(gameLabel('2026-01-01', 7)).toBeNull();
  });
});

describe('shareScore', () => {
  it('counts turns out of the cap, past it when a pair played on, X when unsolved', () => {
    expect(shareScore(6, true, 9)).toBe('6/9');
    expect(shareScore(12, true, 9)).toBe('12/9');
    expect(shareScore(9, false, 9)).toBe('X/9');
  });
});

describe('shareRows', () => {
  it('keeps the seat and drops the letters', () => {
    expect(shareRows(SAMPLE.slice(0, 1))).toEqual([
      { seat: 1, kind: 'hint', colors: ['green', 'green', 'green', 'yellow'] },
    ]);
  });
});

describe('a game revealed before anyone moved', () => {
  it('shares a score and no rows', () => {
    const text = shareText({
      label: 'Test puzzle 1',
      turns: [],
      won: false,
      maxTurns: 9,
      players: PLAYERS,
    });
    expect(text.trimEnd()).toBe('2 Down · Test puzzle 1\nX/9\n🟣 Me · 🔷 Maya');
  });
});

describe('inviteText', () => {
  it('says whose turn it is and shows the hint’s colors', () => {
    expect(inviteText(['yellow', 'green', 'grey'])).toBe(
      'I left you a hint in 2 Down. Your turn.\n🟧🟩⬜',
    );
  });
});
