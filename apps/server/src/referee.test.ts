import { describe, expect, it } from 'vitest';
import {
  firstSeatOn,
  viewFor,
  type ClientMessage,
  type Move,
  type Seat,
  type TeamView,
} from '@two-down/game';
import { lexicon } from './api';
import {
  backfillDays,
  judge,
  mayShowSpelling,
  newRoom,
  roomDateFor,
  roomNames,
  unfinished,
  viewMessage,
  type RoomRecord,
} from './referee';
import { createTeam } from './teams';

/**
 * The sample game. Sam (seat 1) solves DOLPHIN and holds HARVEST +
 * OUNC; Maya (seat 2) solves HARVEST and holds DOLPHIN + EARS. Test puzzle 1
 * is odd, so Sam goes first.
 */
const SAMPLE = {
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ],
} as const;
const team: TeamView = { names: { 1: 'Sam', 2: 'Maya' }, online: { 1: true, 2: true } };

const move = (turn: number, m: Move): ClientMessage => ({ type: 'move', turn, move: m });

function play(room: RoomRecord, seat: Seat, message: ClientMessage): RoomRecord {
  const outcome = judge(room, seat, message, lexicon);
  if (outcome.kind !== 'changed') throw new Error(`refused: ${outcome.reply.reason}`);
  return outcome.room;
}

describe('referee', () => {
  it('alternates who goes first by day', () => {
    expect(firstSeatOn('2026-12-18')).toBe(1);
    expect(firstSeatOn('2026-12-19')).toBe(2);
  });

  it('lets whoever started a practice game go first, any day, and marks it practice', () => {
    const room = newRoom('practice-team', '2026-12-19', SAMPLE, { practice: true });
    expect(room.practice).toBe(true);
    expect(room.state.firstSeat).toBe(1);
    expect(newRoom('team', '2026-12-19', SAMPLE).practice).toBeUndefined();
  });

  it('shows a partner how many letters are down only on that player’s own turn', () => {
    const spelling = (turn: number) =>
      ({ type: 'spelling', turn, kind: 'hint', count: 2 }) as const;
    const room = newRoom('team', '2026-12-18', SAMPLE);
    expect(mayShowSpelling(room, 1, spelling(1))).toBe(true);
    expect(mayShowSpelling(room, 2, spelling(1))).toBe(false);
    // One that crossed the move on its way here.
    const played = play(room, 1, move(1, { kind: 'hint', word: 'haunt' }));
    expect(mayShowSpelling(played, 1, spelling(1))).toBe(false);
    expect(mayShowSpelling({ ...room, gaveUp: true }, 1, spelling(1))).toBe(false);
  });

  it('referees the sample game to 5 turns, never telling a phone its own word', () => {
    let room = newRoom('team', '2026-12-18', SAMPLE);
    const seen: Record<Seat, string[]> = { 1: [], 2: [] };
    const look = () => {
      for (const seat of [1, 2] as const)
        seen[seat].push(JSON.stringify(viewMessage(room, seat, team)));
    };
    look();
    room = play(room, 1, move(1, { kind: 'hint', word: 'hare' }));
    look();
    room = play(room, 2, move(2, { kind: 'hint', word: 'hold' }));
    look();
    room = play(room, 1, move(3, { kind: 'hint', word: 'stove' }));
    look();
    // Until Maya solves, nothing sent to Maya's phone holds HARVEST.
    expect(seen[2].join('')).not.toContain('harvest');
    room = play(room, 2, move(4, { kind: 'guess', word: 'harvest' }));
    look();
    expect(seen[1].join('')).not.toContain('dolphin');
    room = play(room, 1, move(5, { kind: 'guess', word: 'dolphin' }));

    const end = viewMessage(room, 1, team);
    if (end.type !== 'view') throw new Error('expected a view');
    expect(end.view.status).toBe('won');
    expect(end.view.turns).toHaveLength(5);
    expect(end.view.words).toEqual({ 1: 'dolphin', 2: 'harvest' });
    expect(end.view.turns.map((t) => (t.kind === 'hint' ? t.colors.join(' ') : t.kind))).toEqual([
      'green green green yellow',
      'yellow green green yellow',
      'yellow yellow grey green green',
      'guess',
      'guess',
    ]);
  });

  it('refuses stale and out-of-turn moves without changing anything', () => {
    const room = newRoom('team', '2026-12-18', SAMPLE);
    expect(judge(room, 2, move(1, { kind: 'hint', word: 'hold' }), lexicon)).toEqual({
      kind: 'refused',
      reply: { type: 'refused', reason: 'not-your-turn' },
    });
    const after = play(room, 1, move(1, { kind: 'hint', word: 'hare' }));
    // The same move again, as from a double tap.
    expect(judge(after, 1, move(1, { kind: 'hint', word: 'hare' }), lexicon)).toEqual({
      kind: 'refused',
      reply: { type: 'refused', reason: 'stale' },
    });
  });

  it('refuses a move from a screen that missed a pass, though a pass is free', () => {
    let room = play(
      newRoom('team', '2026-12-18', SAMPLE),
      1,
      move(1, { kind: 'guess', word: 'dolphin' }),
    );
    room = play(room, 2, move(2, { kind: 'pass' }));
    expect(judge(room, 1, move(2, { kind: 'pass' }), lexicon)).toEqual({
      kind: 'refused',
      reply: { type: 'refused', reason: 'stale' },
    });
    room = play(room, 1, move(3, { kind: 'pass' }));
    expect(room.state.turns).toHaveLength(3);
  });

  it('passes on rule refusals with their detail', () => {
    const room = newRoom('team', '2026-12-18', SAMPLE);
    expect(judge(room, 1, move(1, { kind: 'hint', word: 'harvests' }), lexicon)).toEqual({
      kind: 'refused',
      reply: { type: 'refused', reason: 'not-in-hand', detail: 's' },
    });
  });

  it('reveals both words only once both players agree, and then takes no moves', () => {
    const asked = play(newRoom('team', '2026-12-18', SAMPLE), 2, { type: 'reveal' });
    const ask = viewMessage(asked, 1, team);
    expect(ask.type === 'view' && ask.revealAsk).toBe(2);
    expect(ask.type === 'view' && ask.view.words[1]).toBeNull();
    // Asking twice changes nothing; the partner has to answer.
    expect(judge(asked, 2, { type: 'reveal' }, lexicon).kind).toBe('refused');

    const room = play(asked, 1, { type: 'reveal' });
    for (const seat of [1, 2] as const) {
      const message = viewMessage(room, seat, team);
      expect(message.type === 'view' && message.view.words).toEqual({ 1: 'dolphin', 2: 'harvest' });
      expect(message.type === 'view' && message.revealAsk).toBeNull();
    }
    expect(judge(room, 1, move(1, { kind: 'pass' }), lexicon).kind).toBe('refused');
  });

  it('lets either player turn down or withdraw an ask to reveal', () => {
    const asked = play(newRoom('team', '2026-12-18', SAMPLE), 1, { type: 'reveal' });
    const declined = play(asked, 2, { type: 'keep-playing' });
    expect(declined.revealAsk).toBeNull();
    expect(declined.gaveUp).toBe(false);
    const withdrawn = play(asked, 1, { type: 'keep-playing' });
    expect(withdrawn.revealAsk).toBeNull();
    // The game goes on.
    expect(play(declined, 1, move(1, { kind: 'hint', word: 'hare' })).state.turns).toHaveLength(1);
  });
});

describe('roomDateFor', () => {
  const today = '2026-12-19';
  const yes = () => Promise.resolve(true);
  const no = () => Promise.resolve(false);

  it('opens today’s room when nothing else is asked', async () => {
    expect(await roomDateFor(null, today, yes)).toBe(today);
    expect(await roomDateFor(today, today, yes)).toBe(today);
  });

  it('lets a phone back into last night’s game if it was started', async () => {
    expect(await roomDateFor('2026-12-18', today, yes)).toBe('2026-12-18');
    expect(await roomDateFor('2026-12-18', today, no)).toBe(today);
  });

  it('never opens an older or a future room', async () => {
    expect(await roomDateFor('2026-12-17', today, yes)).toBe(today);
    expect(await roomDateFor('2026-12-20', today, yes)).toBe(today);
    expect(await roomDateFor('nonsense', today, yes)).toBe(today);
  });
});

describe('backfillDays', () => {
  it('lists every day from the team’s first through today', () => {
    expect(backfillDays('2026-12-18', '2026-12-20')).toEqual([
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(backfillDays('2026-12-20', '2026-12-20')).toEqual(['2026-12-20']);
  });

  it('looks back a bounded number of days', () => {
    const days = backfillDays('2020-01-01', '2026-12-20');
    expect(days).toHaveLength(400);
    expect(days.at(-1)).toBe('2026-12-20');
  });

  it('is empty for a team from the future', () => {
    expect(backfillDays('2026-12-21', '2026-12-20')).toEqual([]);
  });

  it('forgets that a phone was notified once the next move is played', () => {
    const told = { ...newRoom('team', '2026-12-18', SAMPLE), notified: true };
    expect(viewMessage(told, 1, team)).toMatchObject({ notified: true });
    const next = play(told, 1, move(1, { kind: 'hint', word: 'hare' }));
    expect(viewMessage(next, 1, team)).toMatchObject({ notified: false });
  });

  it('offers to finish a game only if it was started and left', () => {
    const fresh = newRoom('team', '2026-12-18', SAMPLE);
    expect(unfinished(null)).toBe(false);
    expect(unfinished(viewFor(fresh.state, 1))).toBe(false);
    const hinted = judge(
      fresh,
      1,
      { type: 'move', turn: 1, move: { kind: 'hint', word: 'stove' } },
      { isWord: () => true },
    );
    if (hinted.kind !== 'changed') throw new Error('refused');
    expect(unfinished(viewFor(hinted.room.state, 1))).toBe(true);
    expect(unfinished(viewFor(hinted.room.state, 1, true))).toBe(false);
  });
});

describe('two players acting at the same moment', () => {
  const start = () => newRoom('team', '2026-12-18', SAMPLE);

  it('keeps a win when the partner agrees to reveal just as the last word is solved', () => {
    let room = play(start(), 1, move(1, { kind: 'guess', word: 'dolphin' }));
    room = play(room, 2, { type: 'reveal' });
    room = play(room, 2, move(2, { kind: 'guess', word: 'harvest' }));
    const outcome = judge(room, 1, { type: 'reveal' }, lexicon);
    expect(outcome).toEqual({
      kind: 'refused',
      reply: { type: 'refused', reason: 'game-over' },
    });
  });

  it('reveals the words when both ask at once', () => {
    const room = play(play(start(), 1, { type: 'reveal' }), 2, { type: 'reveal' });
    expect(room.gaveUp).toBe(true);
  });

  it('plays on when a move crosses an ask to reveal', () => {
    let room = play(start(), 2, { type: 'reveal' });
    room = play(room, 1, move(1, { kind: 'hint', word: 'hare' }));
    expect(room.state.turns).toHaveLength(1);
    expect(room.revealAsk).toBe(2);
  });

  it('has nothing to turn down once an ask is withdrawn', () => {
    const room = play(play(start(), 2, { type: 'reveal' }), 2, { type: 'keep-playing' });
    expect(judge(room, 1, { type: 'keep-playing' }, lexicon).kind).toBe('refused');
  });
});

describe('roomNames', () => {
  const team = createTeam({
    id: 'T',
    name: 'Sam',
    timeZone: 'UTC',
    tokenHash: 'hash',
    inviteSecret: 'secret',
    now: Date.UTC(2026, 11, 18),
  });

  it('covers every day since the team began, a day either side, and its extra games', () => {
    const extras = [{ puzzle: 4, date: '2026-12-19', by: 1 as const }];
    expect(roomNames({ ...team, extras }, '2026-12-19')).toEqual([
      'T:extra-1',
      'T:2026-12-20',
      'T:2026-12-19',
      'T:2026-12-18',
      'T:2026-12-17',
    ]);
  });

  it('is one room for a practice game', () => {
    const practice = { puzzle: 1, date: '2026-12-18' };
    expect(roomNames({ ...team, practice }, '2026-12-25')).toEqual(['T:2026-12-18']);
  });
});
