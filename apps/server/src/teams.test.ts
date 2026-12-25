import { describe, expect, it } from 'vitest';
import { addDays, FREE_EXTRAS, type TileColor } from '@two-down/game';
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
  finishedGames,
  finishExtra,
  finishOpening,
  openExtra,
  PAGE_OF_GAMES,
  roomDay,
  withDay,
  withExtra,
  type ExtraGame,
  waitingHint,
  withoutPlayer,
} from './teams';
import { dayKey } from './words';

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
  const claim = { secret: 'secret-1', name: 'Maya', tokenHash: 'hash-2', now: NOW + 1 };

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
    const full = {
      ...withSubscriber(joined, 2, browser),
      players: { 1: 'list-1', 2: 'list-2' },
    };
    const moving = inviteForPartner(full, 1, 'secret-2', NOW);
    const left = withoutPlayer(moving, 2);
    expect(names(left)).toEqual({ 1: 'Sam', 2: null });
    expect(JSON.stringify(left)).not.toMatch(/Maya|hash-2|push\.example/);
    expect(left.players).toEqual({ 1: 'list-1' });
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
  const game: ExtraGame = { puzzle: 3, date: DAY, by: 1 };

  it('go one at a time, the latest first', () => {
    const one = withExtra(team, { ...game, invite: true });
    expect(openExtra(one)).toBe(1);
    // A second invite between the same two people can put another behind it.
    const two = withExtra(one, { ...game, puzzle: 4 });
    expect(openExtra(two)).toBe(2);
    expect(openExtra(finishExtra(two, 2))).toBe(1);
    expect(openExtra(finishExtra(finishExtra(two, 2), 1))).toBeNull();
  });

  it('leave out the ones that came with an invite when counting the free ones', () => {
    expect(extrasLeft(withExtra(team, { ...game, invite: true }))).toBe(FREE_EXTRAS);
    expect(extrasLeft(withExtra(team, game))).toBe(FREE_EXTRAS - 1);
  });
});

it('remembers what the pair plays for a few days, no more', () => {
  let t = team;
  for (const day of ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21']) {
    t = withDay(t, day, { puzzle: dayKey(day) });
  }
  expect(Object.keys(t.days ?? {})).toEqual(['2026-12-19', '2026-12-20', '2026-12-21']);
});

describe('a pair’s finished games', () => {
  const ids = (page: ReturnType<typeof finishedGames>) => page.games.map((g) => g.id);

  it('are newest first, each day’s in the order they were played, without any still going', () => {
    const extras: ExtraGame[] = [
      { puzzle: 0, date: DAY, by: 1, over: true, invite: true },
      { puzzle: 1, date: DAY, by: 1, over: true },
      { puzzle: 2, date: DAY, by: 2, over: true },
      { puzzle: 3, date: '2026-12-20', by: 1 },
    ];
    const page = finishedGames({ ...team, extras }, [DAY, '2026-12-19'], null);
    expect(ids(page)).toEqual(['2026-12-19', 'extra-3', 'extra-2', DAY, 'extra-1']);
    expect(page.games.at(-1)).toEqual({ id: 'extra-1', date: DAY, extra: 1, invite: true });
    expect(page.more).toBeNull();
  });

  it('come a page at a time, with none missed when a new one is finished in between', () => {
    const days = Array.from({ length: PAGE_OF_GAMES + 3 }, (_, i) => addDays(DAY, i));
    const first = finishedGames(team, days, null);
    expect(first.games).toHaveLength(PAGE_OF_GAMES);
    const rest = finishedGames(team, [...days, addDays(DAY, days.length)], first.more);
    expect([...ids(first), ...ids(rest)]).toEqual([...days].reverse());
    expect(rest.more).toBeNull();
  });
});
