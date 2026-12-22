import { describe, expect, it } from 'vitest';
import { FREE_EXTRAS, type Seat, type TileColor } from '@two-down/game';
import {
  abandoned,
  inviteForPartner,
  names,
  openInvite,
  withSubscriber,
  type PushSubscriber,
} from '@two-down/pair/server';
import {
  claimSeat,
  createTeam,
  extrasLeft,
  finishExtra,
  finishOpening,
  openExtra,
  roomDay,
  startExtra,
  waitingHint,
  withoutPlayer,
  withSeen,
  type TeamRecord,
} from './teams';

const NOW = 1_000_000;
const DAY = '2026-12-18';
const team = createTeam({
  id: 'team-id-16-chars',
  name: 'Sam',
  timeZone: 'UTC',
  tokenHash: 'hash-1',
  inviteSecret: 'secret-1',
  now: NOW,
});

describe('a team that starts with a hint', () => {
  const opening = {
    date: DAY,
    hint: { word: 'hold', colors: ['yellow', 'green', 'green', 'yellow'] as TileColor[] },
    length: 7,
  };
  const opened = { ...team, opening };
  const claim = { secret: 'secret-1', name: 'Mike', tokenHash: 'hash-2', now: NOW + 1 };

  it('keeps the hint through the next day, while nobody has joined', () => {
    expect(roomDay(opened, DAY)).toBe(DAY);
    expect(waitingHint(opened, DAY)).toBe(opening);
    expect(roomDay(opened, '2026-12-19')).toBe(DAY);
    expect(waitingHint(opened, '2026-12-19')).toBe(opening);
    expect(roomDay(opened, '2026-12-20')).toBe('2026-12-20');
    expect(waitingHint(opened, '2026-12-20')).toBeNull();
  });

  it('is an ordinary daily team once someone joins the same day', () => {
    const joined = claimSeat(opened, { ...claim, today: DAY })?.team;
    expect(joined && waitingHint(joined, DAY)).toBeNull();
    expect(joined && roomDay(joined, '2026-12-19')).toBe('2026-12-19');
  });

  it('finishes that game first when someone joins the next morning', () => {
    const joined = claimSeat(opened, { ...claim, today: '2026-12-19' })?.team ?? team;
    expect(waitingHint(joined, '2026-12-19')).toBeNull();
    expect(roomDay(joined, '2026-12-19')).toBe(DAY);
    expect(roomDay(finishOpening(joined, DAY), '2026-12-19')).toBe('2026-12-19');
    // Left unfinished, it makes way for the puzzle after.
    expect(roomDay(joined, '2026-12-20')).toBe('2026-12-20');
  });

  it('forgets a player who leaves, but keeps a link made to bring them back', () => {
    const joined = claimSeat(team, { ...claim, today: DAY })?.team ?? team;
    const browser = { endpoint: 'https://push.example/1' } as PushSubscriber;
    const full = withSeen(withSeen(withSubscriber(joined, 2, browser), 1, [3]), 2, [3, 4]);
    const moving = inviteForPartner(full, 1, 'secret-2', NOW);
    const left = withoutPlayer(moving, 2);
    expect(names(left)).toEqual({ 1: 'Sam', 2: null });
    expect(JSON.stringify(left)).not.toMatch(/Mike|hash-2|push\.example/);
    expect(left.seen).toEqual({ 1: [3] });
    expect(abandoned(left)).toBe(false);
    expect(openInvite(left, 'secret-2', NOW)?.seat).toBe(2);
    // The one who made the link leaves: it would only bring someone into an empty team.
    expect(withoutPlayer(moving, 1).invite).toBeNull();
    expect(abandoned(withoutPlayer(left, 1))).toBe(true);
  });

  it('closes the invite when whoever sent it leaves before anyone joins', () => {
    const left = withoutPlayer(opened, 1);
    expect(openInvite(left, 'secret-1', NOW)).toBeNull();
    expect(abandoned(left)).toBe(true);
  });
});

describe('extra games', () => {
  const pool = { date: DAY, size: 10 };
  const pair = (id: string) => ({
    ...team,
    id,
    seats: { ...team.seats, 2: { name: 'Mike', tokenHash: 'hash-2' } },
  });
  const start = (t: TeamRecord, by: Seat = 1, size = 10) => {
    const next = startExtra(t, by, { date: DAY, size });
    if (!next) throw new Error('No extra game');
    return next;
  };

  it('need a pair and a pool to play from', () => {
    expect(startExtra(team, 1, pool)).toBeNull();
    expect(startExtra(pair('a'), 1, { date: DAY, size: 0 })).toBeNull();
  });

  it('go one at a time: starting again finds the one that’s going', () => {
    const one = start(pair('a'), 2);
    expect(openExtra(one)).toBe(1);
    expect(one.extras?.[0]?.by).toBe(2);
    expect(start(one, 1)).toBe(one);
    const done = finishExtra(one, 1);
    expect(openExtra(done)).toBeNull();
    expect(openExtra(start(done))).toBe(2);
  });

  it('never repeat a puzzle, and stop after the free ones', () => {
    let t: TeamRecord = pair('a');
    for (let n = 1; n <= FREE_EXTRAS; n++) t = finishExtra(start(t), n);
    expect(new Set(t.extras?.map((g) => g.puzzle)).size).toBe(FREE_EXTRAS);
    expect(extrasLeft(t)).toBe(0);
    expect(startExtra(t, 1, pool)).toBeNull();
  });

  it('skip what either player has been given with someone else', () => {
    const all = Array.from({ length: 10 }, (_, i) => i);
    for (const free of all) {
      const taken = all.filter((i) => i !== free);
      const t = withSeen(withSeen(pair('a'), 1, taken.slice(0, 5)), 2, taken.slice(5));
      expect(start(t).extras?.[0]?.puzzle).toBe(free);
    }
  });
});
