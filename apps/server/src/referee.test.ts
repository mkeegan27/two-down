import { describe, expect, it } from 'vitest';
import type { ClientMessage, Move, Seat, TeamView } from '@two-down/game';
import { lexicon } from './api';
import { firstSeatOn, judge, newRoom, viewMessage, type RoomRecord } from './referee';

/**
 * The ruleset's sample game. Sam (seat 1) solves DOLPHIN and holds HARVEST +
 * OUNC; Mike (seat 2) solves HARVEST and holds DOLPHIN + EARS. Test puzzle 1
 * is odd, so Sam goes first.
 */
const SAMPLE = {
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ],
} as const;
const team: TeamView = { names: { 1: 'Sam', 2: 'Mike' }, online: { 1: true, 2: true } };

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

  it('referees the ruleset sample to 5 turns, never telling a phone its own word', () => {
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
    // Until Mike solves, nothing sent to Mike's phone holds HARVEST.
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

  it('passes on rule refusals with their detail', () => {
    const room = newRoom('team', '2026-12-18', SAMPLE);
    expect(judge(room, 1, move(1, { kind: 'hint', word: 'harvests' }), lexicon)).toEqual({
      kind: 'refused',
      reply: { type: 'refused', reason: 'not-in-hand', detail: 's' },
    });
  });

  it('reveals both words to both phones once someone gives up, and then takes no moves', () => {
    const room = play(newRoom('team', '2026-12-18', SAMPLE), 2, { type: 'reveal' });
    for (const seat of [1, 2] as const) {
      const message = viewMessage(room, seat, team);
      expect(message.type === 'view' && message.view.words).toEqual({ 1: 'dolphin', 2: 'harvest' });
    }
    expect(judge(room, 1, move(1, { kind: 'pass' }), lexicon).kind).toBe('refused');
  });
});
