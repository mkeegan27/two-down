import { describe, expect, it } from 'vitest';
import { setLexicon } from './lexicon.ts';
import {
  addPlayer,
  guessWord,
  hurry,
  MAX_PLAYERS,
  newParty,
  nextRound,
  parsePartyMessage,
  partyView,
  passHint,
  removePlayer,
  robotGuess,
  robotHint,
  sendHint,
  startGame,
  type PartyGame,
  type PartyResult,
} from './party.ts';

const SECRET = { word: 'dolphin', decoys: 'ears' };
const words = ['hold', 'send', 'hose', 'polish', 'dolphin', 'dolphins', 'harvest', 'hen', 'zoo'];
const lexicon = setLexicon(words);
const everyone = new Set([1, 2, 3, 4, 5]);

function ok(result: PartyResult): PartyGame {
  if (!result.ok) throw new Error(result.error);
  return result.game;
}

function partyOf(...names: string[]): PartyGame {
  return names.reduce((game, name) => ok(addPlayer(game, name)), newParty());
}

/** Sam (1) guesses first. Maya, Jo and Al (2, 3, 4) hint. */
const started = () => ok(startGame(partyOf('Sam', 'Maya', 'Jo', 'Al'), everyone, SECRET));

const hinted = (...hints: string[]) =>
  hints.reduce((game, word, i) => ok(sendHint(game, i + 2, word, lexicon)), started());

describe('joining', () => {
  it('keeps names apart and stops at eight', () => {
    let game = partyOf('Sam', 'sam');
    expect(game.players.map((p) => p.name)).toEqual(['Sam', 'sam 2']);
    while (game.players.length < MAX_PLAYERS) game = ok(addPlayer(game, null));
    expect(game.players.filter((p) => p.robot)).toHaveLength(6);
    expect(new Set(game.players.map((p) => p.name)).size).toBe(8);
    expect(addPlayer(game, 'Jo')).toEqual({ ok: false, error: 'full' });
  });

  it('needs three players who are here', () => {
    const game = partyOf('Sam', 'Maya', 'Jo');
    expect(startGame(game, new Set([1, 2]), SECRET)).toEqual({ ok: false, error: 'need-players' });
  });
});

describe('hinting', () => {
  it('hides the word from the guesser alone', () => {
    const game = started();
    const sam = partyView(game, 1, everyone).round;
    expect(sam).toMatchObject({ word: null, hand: null, clashes: null, length: 7 });
    expect(partyView(game, 2, everyone).round?.word).toBe('dolphin');
  });

  it('never tells the guesser the word or a hint before its time', () => {
    const game = hinted('polish', 'hold', 'hose');
    const sent = JSON.stringify(partyView(game, 1, everyone));
    expect(sent).toContain('hold');
    for (const hidden of ['dolphin', 'polish', 'hose', 'ears']) expect(sent).not.toContain(hidden);
  });

  it('refuses hints the game would', () => {
    const game = started();
    const error = (word: string, by = 2) => {
      const result = sendHint(game, by, word, lexicon);
      return result.ok ? null : result.error;
    };
    expect(error('ho')).toBe('too-short');
    expect(error('zoo')).toBe('not-in-hand');
    expect(error('dohl')).toBe('not-a-word');
    expect(error('dolphins')).toBe('gives-away-secret');
    expect(error('hold', 1)).toBe('not-now');
  });

  it('shows the shortest first, then the first sent', () => {
    const game = hinted('polish', 'send', 'hold');
    expect(game.round?.queue.map((h) => h.word)).toEqual(['send', 'hold', 'polish']);
    expect(game.phase).toBe('guess');
  });

  it('cancels every copy of a match', () => {
    const game = hinted('hold', 'polish', 'hold');
    expect(game.round?.queue.map((h) => h.word)).toEqual(['polish']);
    expect(game.round?.clashes).toEqual([{ word: 'hold', by: [2, 4] }]);
    expect(partyView(game, 1, everyone).round).toMatchObject({ cancelled: 2, clashes: null });
  });

  it('ends the round when every hint matched', () => {
    const game = hinted('hold', 'hold', 'hold');
    expect(game).toMatchObject({ phase: 'shown', round: { end: 'clash' } });
  });

  it('lets someone who has sent theirs move on without the rest', () => {
    const game = hinted('hold');
    expect(hurry(game, 3, everyone).ok).toBe(false);
    expect(ok(hurry(game, 2, everyone)).phase).toBe('guess');
  });
});

describe('guessing', () => {
  it('scores the guesser and the hint that was showing', () => {
    let game = hinted('polish', 'send', 'hold');
    game = ok(guessWord(game, 1, 'harvest', lexicon));
    expect(game.round).toMatchObject({ shown: 2, misses: ['harvest'] });
    expect(guessWord(game, 1, 'harvest', lexicon)).toMatchObject({ error: 'already-guessed' });
    expect(guessWord(game, 2, 'dolphin', lexicon)).toMatchObject({ error: 'not-now' });
    game = ok(guessWord(game, 1, 'DOLPHIN', lexicon));
    expect(game.round?.end).toBe('solved');
    // HOLD was up: that was Al's.
    expect(game.players.map((p) => p.score)).toEqual([1, 0, 0, 1]);
  });

  it('runs out after the last hint', () => {
    let game = hinted('polish', 'send', 'hold');
    game = ok(passHint(ok(passHint(ok(passHint(game, 1)), 1)), 1));
    expect(game).toMatchObject({ phase: 'shown', round: { end: 'missed' } });
  });

  it('can be skipped only once the guesser is gone', () => {
    const game = hinted('polish', 'send', 'hold');
    expect(hurry(game, 2, everyone).ok).toBe(false);
    expect(ok(hurry(game, 2, new Set([2, 3, 4]))).round?.end).toBe('skipped');
  });
});

describe('a whole game', () => {
  it('gives everyone the same number of goes, then ends', () => {
    let game = started();
    const guessers: (number | undefined)[] = [];
    while (game.phase !== 'over') {
      guessers.push(game.round?.guesser);
      const hinters = game.round?.hinters ?? [];
      game = hinters.reduce((g, id) => ok(sendHint(g, id, 'hold', lexicon)), game);
      game = ok(nextRound(game, everyone, SECRET));
    }
    expect(guessers).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(ok(startGame(game, everyone, SECRET)).players.every((p) => p.score === 0)).toBe(true);
  });

  it('carries on when someone leaves', () => {
    const game = hinted('polish', 'send');
    // Al was the last one still thinking.
    expect(removePlayer(game, 4).phase).toBe('guess');
    expect(removePlayer(game, 1).round?.end).toBe('skipped');
  });

  it('passes over someone who is away, and waits a round for someone new', () => {
    let game = ok(addPlayer(hinted('hold', 'hold', 'hold'), 'Kit'));
    expect(game.round?.hinters).toEqual([2, 3, 4]);
    game = ok(nextRound(game, new Set([1, 3, 4, 5]), SECRET));
    expect(game.round).toMatchObject({ guesser: 3, hinters: [1, 4, 5] });
  });
});

describe('robots', () => {
  it('hint with a word they know, spelled from the tiles', () => {
    for (let i = 0; i < 20; i++) {
      const word = robotHint(SECRET, words, () => i / 20);
      expect(['hold', 'send', 'hose', 'polish', 'hen']).toContain(word);
    }
  });

  it('guess only words that fit every hint showing', () => {
    const { round } = hinted('hold', 'send', 'hose');
    if (!round) throw new Error('No round');
    expect(robotGuess(round, words, () => 0)).toBe('dolphin');
    expect(robotGuess(round, ['harvest'], () => 0)).toBeNull();
  });
});

it('reads only messages a phone can send', () => {
  expect(parsePartyMessage('{"type":"hint","word":"hold"}')).toEqual({
    type: 'hint',
    word: 'hold',
  });
  for (const bad of [
    '',
    'null',
    '{}',
    '{"type":"win"}',
    '{"type":"hint"}',
    '{"type":"guess","word":7}',
  ])
    expect(parsePartyMessage(bad)).toBeNull();
});
