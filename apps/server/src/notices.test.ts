import { describe, expect, it } from 'vitest';
import { applyMove, newGame, type GameState, type Move, type Seat } from '@two-down/game';
import { noticeAfter, turnNotice } from './notices';
import type { RoomRecord } from './referee';

describe('what a notice says', () => {
  const start = newGame(
    {
      words: [
        { word: 'dolphin', decoys: 'ears' },
        { word: 'harvest', decoys: 'ounc' },
      ],
    },
    { firstSeat: 1, maxTurns: null },
  );
  const play = (state: GameState, seat: Seat, move: Move) => {
    const result = applyMove(state, seat, move, { isWord: () => true });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  };
  const NAMES = { 1: 'Sam', 2: 'Maya' };

  it('says what happened, then whose turn it is, without a letter from the game', () => {
    const hinted = play(start, 1, { kind: 'hint', word: 'stove' });
    expect(turnNotice(hinted, 2, NAMES)).toEqual({
      title: 'Sam left you a hint',
      body: 'Your turn.',
    });
    expect(turnNotice(hinted, 1, NAMES)).toBeNull();
    expect(turnNotice(start, 2, NAMES)).toBeNull();

    const missed = play(hinted, 2, { kind: 'guess', word: 'harness' });
    expect(turnNotice(missed, 1, NAMES)).toEqual({
      title: 'Maya guessed and missed',
      body: 'Your turn.',
    });
    const solved = play(missed, 1, { kind: 'guess', word: 'dolphin' });
    expect(turnNotice(solved, 2, NAMES)).toEqual({
      title: 'Sam got their word',
      body: 'Your turn.',
    });
    const won = play(solved, 2, { kind: 'guess', word: 'harvest' });
    expect(turnNotice(won, 1, NAMES)).toEqual({
      title: 'You solved it!',
      body: 'You and Maya, in 4 turns.',
    });
    const passed = play(solved, 2, { kind: 'pass' });
    expect(turnNotice(passed, 1, NAMES)).toEqual({ title: 'Maya passed', body: 'Your turn.' });
    const later = play(play(passed, 1, { kind: 'pass' }), 2, { kind: 'guess', word: 'harvest' });
    expect(turnNotice(later, 1, NAMES)?.body).toBe('You and Maya, in 4 turns.');
  });

  describe('and when it’s sent', () => {
    const room = (state: GameState, extra: Partial<RoomRecord> = {}): RoomRecord => ({
      version: 1,
      teamId: 'team',
      date: '2026-12-18',
      state,
      gaveUp: false,
      ...extra,
    });
    const hinted = play(start, 1, { kind: 'hint', word: 'stove' });

    it('stays quiet while they have the game open', () => {
      expect(noticeAfter(room(hinted), 1, 'move', NAMES, true)).toBeNull();
      expect(noticeAfter(room(hinted), 1, 'reveal', NAMES, true)).toBeNull();
      expect(noticeAfter(room(hinted), 1, 'move', NAMES, false)).toEqual({
        title: 'Sam left you a hint',
        body: 'Your turn.',
      });
    });

    it('tells them of an ask to reveal, but not of the answer', () => {
      expect(noticeAfter(room(hinted, { revealAsk: 2 }), 2, 'reveal', NAMES, false)).toEqual({
        title: 'Maya wants to reveal the words',
        body: 'Agree, or keep playing.',
      });
      expect(noticeAfter(room(hinted), 1, 'keep-playing', NAMES, false)).toBeNull();
      expect(noticeAfter(room(hinted, { gaveUp: true }), 1, 'reveal', NAMES, false)).toBeNull();
    });

    it('never comes from a practice game', () => {
      expect(noticeAfter(room(hinted, { practice: true }), 1, 'move', NAMES, false)).toBeNull();
    });
  });
});
