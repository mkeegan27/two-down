import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeResponse, FakeSocket, FakeSocketPair } from './testing/cloudflare';
import { finish, seeded, World, type Person, type Room } from './testing/players';
import { EXTRA_COUNT } from './api';
import { dayKey, isDaily, ownKey } from './words';

vi.mock('../../../data/puzzles.json', async () => ({
  default: (await import('./testing/puzzles')).madeUp(),
}));

/**
 * Every order in which people can come to play, one test for each. All of them
 * also check the rule that matters most: nobody is ever shown a puzzle in two
 * different games (see `Person.see`).
 */

const TODAY = '2026-12-28';
const at = (time: string) => vi.setSystemTime(new Date(time));

let world: World;
let sam: Person;
let maya: Person;
let alex: Person;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(`${TODAY}T15:00:00Z`);
  vi.stubGlobal('Response', FakeResponse);
  vi.stubGlobal('WebSocketPair', FakeSocketPair);
  vi.stubGlobal('WebSocket', FakeSocket);
  world = new World(seeded(1));
  sam = world.person('Sam');
  maya = world.person('Maya');
  alex = world.person('Alex');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** `a` invites `b`, who opens the link and joins. Returns the team they're on. */
async function pairUp(a: Person, b: Person, withHint = true): Promise<string> {
  const { link } = await a.phone.invite(withHint);
  await b.phone.open(link);
  return (await b.phone.join(link)).id;
}

const both = (team: string, a: Person, b: Person): Promise<[Room, Room]> =>
  Promise.all([a.phone.play(team), b.phone.play(team)]);

/** Plays whatever `team` has next, to the end. Says which puzzle it was. */
async function playOut(team: string, a: Person, b: Person) {
  const [one, two] = await both(team, a, b);
  await finish(one, two);
  const { puzzle } = one;
  one.close();
  two.close();
  return puzzle;
}

/** A pair whose first game is behind them, a few days ago. */
async function regulars(a: Person, b: Person): Promise<string> {
  at('2026-12-20T15:00:00Z');
  const team = await pairUp(a, b);
  await playOut(team, a, b);
  at(`${TODAY}T15:00:00Z`);
  return team;
}

describe('a new friend', () => {
  it('gets the invite’s own words, then the day’s puzzle, when it’s new to both', async () => {
    const team = await pairUp(sam, maya);
    const [hers, his] = [await maya.phone.play(team), await sam.phone.play(team)];
    expect(hers.game.turns).toHaveLength(1);
    expect(hers.mine).toBe(true);
    expect(isDaily(hers.puzzle)).toBe(false);
    await finish(his, hers);
    expect((await sam.phone.start(team)).daily).toBe(true);
    expect(await playOut(team, sam, maya)).toBe(dayKey(TODAY));
  });

  it('counts one game a day with you, and keeps how long its words were', async () => {
    const team = await pairUp(sam, maya);
    const counted = async () => {
      const { pair, latest } = await sam.phone.stats(team);
      return { played: pair.played, length: latest?.length };
    };
    await playOut(team, sam, maya);
    expect(await counted()).toEqual({ played: 1, length: 6 });
    await playOut(team, sam, maya);
    expect(await counted()).toEqual({ played: 1, length: 7 });
  });

  it.each(['the sender', 'the friend'])(
    'gets other words next when %s has had the day’s',
    async (who) => {
      const had = who === 'the sender' ? sam : maya;
      const other = await regulars(had, alex);
      expect(await playOut(other, had, alex)).toBe(dayKey(TODAY));
      const team = await pairUp(sam, maya);
      await playOut(team, sam, maya);
      expect((await maya.phone.start(team)).daily).toBe(false);
      expect(isDaily(await playOut(team, sam, maya))).toBe(false);
    },
  );

  it('still finds the hint when either plays with someone else before opening the link', async () => {
    const withAlex = await regulars(sam, alex);
    const { link } = await sam.phone.invite();
    await playOut(withAlex, sam, alex);
    expect((await maya.phone.open(link)).hint).toMatchObject({ word: 'seat' });
    const team = (await maya.phone.join(link)).id;
    await playOut(team, sam, maya);
    expect(isDaily(await playOut(team, sam, maya))).toBe(false);
  });

  it('gets words nobody else was sent, with several invites out at once', async () => {
    const links = [];
    for (let i = 0; i < 5; i++) links.push(await sam.phone.invite());
    const puzzles = links.map(({ id }) => world.team(id).extras?.[0]?.puzzle);
    expect(new Set(puzzles).size).toBe(5);
    await maya.phone.join(links[0]?.link ?? '');
    await alex.phone.join(links[1]?.link ?? '');
    await Promise.all([
      playOut(links[0]?.id ?? '', sam, maya),
      playOut(links[1]?.id ?? '', sam, alex),
    ]);
  });

  it('goes first on new words, with no hint shown, when they’ve seen the invite’s', async () => {
    const { link, id } = await sam.phone.invite();
    const seen = world.team(id).extras?.[0]?.puzzle ?? -1;
    // Rare, so it's set up here: Maya had the same words in a game with someone else.
    const other = world.team(await pairUp(maya, alex));
    await world.env.PLAYERS.getByName(other.players?.[1] ?? '').hold(ownKey(seen), 'that game');

    const peeked = await maya.phone.open(link);
    expect(peeked).toMatchObject({ status: 200, from: 'Sam', seat: 2 });
    expect(peeked.hint).toBeUndefined();
    const waiting = await sam.phone.play(id);
    await maya.phone.join(link);
    const room = await maya.phone.play(id);
    expect(room.mine).toBe(true);
    expect(room.game.turns).toHaveLength(0);
    expect(room.puzzle).not.toBe(ownKey(seen));
    // Sam's phone, open on the invite all along, is on the same words.
    expect(waiting.puzzle).toBe(room.puzzle);
    await finish(waiting, room);
  });

  it('joins and answers the hint at once, so the sender never sees one without the other', async () => {
    const { link, id } = await sam.phone.invite();
    const waiting = await sam.phone.play(id);
    await maya.phone.open(link);
    await maya.phone.join(link, 'seat');
    const together = waiting.views.filter(({ team }) => team.names[2] !== null);
    expect(together.length).toBeGreaterThan(0);
    for (const { view } of together) {
      expect(view.turns).toMatchObject([{ seat: 1 }, { kind: 'hint', word: 'seat', seat: 2 }]);
    }
    expect(waiting.mine).toBe(true);
    await finish(waiting, await maya.phone.play(id));
  });

  it.each(['zzz', 'notaword', '', '?'])(
    'still joins if the answer can’t be played: “%s”',
    async (hint) => {
      const { link, id } = await sam.phone.invite();
      const waiting = await sam.phone.play(id);
      await maya.phone.join(link, hint);
      expect(waiting.view?.team.names).toEqual({ 1: 'Sam', 2: 'Maya' });
      const room = await maya.phone.play(id);
      expect(room.game.turns).toHaveLength(1);
      expect(room.mine).toBe(true);
      await finish(waiting, room);
    },
  );

  it('never plays an answer on words it wasn’t spelled for', async () => {
    const { link, id } = await sam.phone.invite();
    const seen = world.team(id).extras?.[0]?.puzzle ?? -1;
    const other = world.team(await pairUp(maya, alex));
    await world.env.PLAYERS.getByName(other.players?.[1] ?? '').hold(ownKey(seen), 'that game');
    await maya.phone.join(link, 'seat');
    const room = await maya.phone.play(id);
    expect(room.game.turns).toHaveLength(0);
    expect(room.mine).toBe(true);
  });

  it('ends up on one team when you invite each other, with both games kept', async () => {
    const [mine, theirs] = [await sam.phone.invite(), await maya.phone.invite()];
    await maya.phone.open(mine.link);
    await sam.phone.open(theirs.link);
    await maya.phone.join(mine.link);
    const kept = (await sam.phone.join(theirs.link)).id;
    expect((await sam.phone.teams()).map((t) => t.id)).toEqual([kept]);
    expect((await maya.phone.teams()).map((t) => t.id)).toEqual([kept]);
    expect(world.team(kept).extras).toHaveLength(2);
    await playOut(kept, sam, maya);
    await playOut(kept, sam, maya);
    expect(await playOut(kept, sam, maya)).toBe(dayKey(TODAY));
  });

  it('ends up on one team even when you open each other’s links at the same moment', async () => {
    for (let seed = 1; seed <= 25; seed++) {
      world = new World(seeded(seed));
      const [a, b] = [world.person('Sam'), world.person('Maya')];
      const [mine, theirs] = await Promise.all([a.phone.invite(), b.phone.invite()]);
      await Promise.all([a.phone.join(theirs.link), b.phone.join(mine.link)]);
      const [hers, his] = [await b.phone.teams(), await a.phone.teams()];
      expect(his.map((t) => t.id)).toHaveLength(1);
      expect(hers.map((t) => t.id)).toEqual(his.map((t) => t.id));
      const team = his[0]?.id ?? '';
      await playOut(team, a, b);
      await playOut(team, a, b);
      expect(await playOut(team, a, b)).toBe(dayKey(TODAY));
    }
  });

  it('who’s already a partner stays on one team when your new links cross', async () => {
    for (let seed = 1; seed <= 25; seed++) {
      world = new World(seeded(seed));
      const [a, b] = [world.person('Sam'), world.person('Maya')];
      const team = await regulars(a, b);
      const [mine, theirs] = await Promise.all([a.phone.invite(), b.phone.invite()]);
      await Promise.all([a.phone.join(theirs.link), b.phone.join(mine.link)]);
      for (const { phone } of [a, b]) {
        expect((await phone.teams()).map((t) => t.id)).toEqual([team]);
      }
      expect(world.team(team).extras).toHaveLength(3);
    }
  });

  it('who’s already a partner gets the game on the team you have', async () => {
    const team = await regulars(sam, maya);
    const { link } = await sam.phone.invite();
    const waiting = await sam.phone.play((await sam.phone.teams())[1]?.id ?? '');
    await maya.phone.open(link);
    expect((await maya.phone.join(link)).id).toBe(team);
    // Sam's phone was open on the invite, and is told where the game went.
    expect(waiting.moved).toMatchObject({ team, extra: 2 });
    expect((await sam.phone.teams()).map((t) => t.id)).toEqual([team]);
    const room = await maya.phone.play(team);
    expect(room.game.turns).toHaveLength(1);
    expect(room.mine).toBe(true);
    await playOut(team, sam, maya);
    expect(await playOut(team, sam, maya)).toBe(dayKey(TODAY));
  });

  it('keeps the same hint and turn when the team you have sits the other way round', async () => {
    const team = await regulars(maya, sam);
    const { link } = await sam.phone.invite();
    await maya.phone.open(link);
    await maya.phone.join(link);
    const room = await maya.phone.play(team);
    expect(room.game.turns).toMatchObject([{ kind: 'hint', word: 'seat', seat: 2 }]);
    expect(room.seat).toBe(1);
    expect(room.mine).toBe(true);
    await finish(await sam.phone.play(team), room);
  });

  it('is told who the link was from when someone else used it first', async () => {
    const { link } = await sam.phone.invite();
    await Promise.all([maya.phone.open(link), alex.phone.open(link)]);
    const tries = await Promise.allSettled([maya.phone.join(link), alex.phone.join(link)]);
    expect(tries.map((t) => t.status).sort()).toEqual(['fulfilled', 'rejected']);
    const late = tries[0].status === 'rejected' ? maya : alex;
    expect(await late.phone.open(link)).toMatchObject({ status: 410, from: 'Sam', taken: true });
    // Then the way on is an invite of their own, which makes it the pair they wanted.
    const team = await pairUp(late, sam);
    await playOut(team, late, sam);
  });

  it('goes straight to the game when they tap the link again', async () => {
    const { link, id } = await sam.phone.invite();
    await maya.phone.join(link);
    expect(await maya.phone.open(link)).toMatchObject({ status: 200, joined: id });
    at(`${TODAY}T15:01:00Z`);
    // Also when the link's team has since become part of another.
    const again = await sam.phone.invite();
    await maya.phone.join(again.link);
    expect(await maya.phone.open(again.link)).toMatchObject({ joined: id });
  });

  it('can’t be yourself, on this phone or another you’ve brought your teams to', async () => {
    const app = sam.phone.another();
    await regulars(sam, maya);
    await sam.phone.bringTo(app);
    const { link } = await sam.phone.invite();
    expect(await sam.phone.open(link)).toMatchObject({ own: true });
    expect(await app.open(link)).toMatchObject({ own: true });
    // The hint they sent is there to see again, on both.
    expect((await sam.phone.open(link)).hint).toMatchObject({ word: 'seat' });
    expect((await app.open(link)).hint).toMatchObject({ word: 'seat' });
    await expect(app.join(link)).rejects.toThrow('403');
  });

  it('gets the same hint after midnight, and in a new link after a day', async () => {
    const { link, id } = await sam.phone.invite();
    at('2026-12-29T09:00:00Z');
    expect((await maya.phone.open(link)).hint).toMatchObject({ word: 'seat' });
    at('2026-12-29T16:00:00Z');
    expect(await maya.phone.open(link)).toMatchObject({ status: 410, from: 'Sam' });
    expect((await maya.phone.open(link)).taken).toBeUndefined();
    const fresh = await sam.phone.link(id);
    expect((await maya.phone.open(fresh)).hint).toMatchObject({ word: 'seat' });
    await maya.phone.join(fresh);
    await playOut(id, sam, maya);
    expect(await playOut(id, sam, maya)).toBe(dayKey('2026-12-29'));
  });

  it('gets the day’s puzzle from a code or a link without a hint, and the one who joins goes first', async () => {
    const { id, shortCode } = await sam.phone.invite(false);
    const waiting = await sam.phone.play(id);
    expect(waiting.view).toBeNull();
    const link = await maya.phone.enter(shortCode?.code ?? '');
    expect((await maya.phone.open(link)).hint).toBeUndefined();
    await maya.phone.join(link);
    expect(waiting.mine).toBe(false);
    const room = await maya.phone.play(id);
    expect(room.mine).toBe(true);
    expect(waiting.puzzle).toBe(dayKey(TODAY));
    await finish(room, waiting);
  });

  it('gets other words from a link without a hint when either has had the day’s', async () => {
    const withAlex = await regulars(sam, alex);
    await playOut(withAlex, sam, alex);
    const team = await pairUp(sam, maya, false);
    expect(isDaily(await playOut(team, sam, maya))).toBe(false);
  });

  it('can be your seventh partner and more', async () => {
    const friends = Array.from({ length: 9 }, (_, i) => world.person(`Friend ${i}`));
    for (const friend of friends) await playOut(await pairUp(sam, friend), sam, friend);
    expect(await sam.phone.teams()).toHaveLength(9);
    const puzzles = [];
    for (const [i, { id }] of (await sam.phone.teams()).entries()) {
      const friend = friends[i];
      if (friend) puzzles.push(await playOut(id, sam, friend));
    }
    expect(puzzles.filter(isDaily)).toHaveLength(1);
    expect(new Set(puzzles).size).toBe(9);
  });
});

describe('a partner you have', () => {
  it('gets the day’s puzzle when neither has started it, and other words when either has', async () => {
    const withMaya = await regulars(sam, maya);
    const withAlex = await regulars(sam, alex);
    expect((await sam.phone.start(withAlex)).daily).toBe(true);
    expect(await playOut(withMaya, sam, maya)).toBe(dayKey(TODAY));
    expect((await alex.phone.start(withAlex)).daily).toBe(false);
    expect(isDaily(await playOut(withAlex, sam, alex))).toBe(false);
  });

  it('counts the day’s puzzle as started from the moment you’ve seen it', async () => {
    const withMaya = await regulars(sam, maya);
    const withAlex = await regulars(sam, alex);
    (await sam.phone.play(withMaya)).close();
    expect(isDaily((await alex.phone.play(withAlex)).puzzle)).toBe(false);
  });

  it('is on the same words as you, whoever opens the game first', async () => {
    const team = await regulars(sam, maya);
    const hers = await maya.phone.play(team);
    if (hers.mine) await hers.turn();
    hers.close();
    const his = await sam.phone.play(team);
    expect(his.puzzle).toBe(hers.puzzle);
    await finish(his, await maya.phone.play(team));
  });

  it('never shares words with another game started at the same moment', async () => {
    for (let seed = 1; seed <= 25; seed++) {
      at(`${TODAY}T15:00:00Z`);
      world = new World(seeded(seed));
      const [a, b, c] = ['Sam', 'Maya', 'Alex'].map((n) => world.person(n)) as [
        Person,
        Person,
        Person,
      ];
      const [ab, ac] = [await regulars(a, b), await regulars(a, c)];
      const rooms = await Promise.all([b.phone.play(ab), c.phone.play(ac)]);
      const puzzles = rooms.map((r) => r.puzzle);
      expect(puzzles.filter(isDaily).length).toBeLessThanOrEqual(1);
      await Promise.all([playOut(ab, a, b), playOut(ac, a, c)]);
    }
  });

  it('may miss the day’s puzzle when three of you all play each other', async () => {
    const pairs = [
      [sam, maya],
      [maya, alex],
      [alex, sam],
    ] as const;
    const teams = [];
    for (const [a, b] of pairs) teams.push(await regulars(a, b));
    const puzzles = [];
    for (const [i, [a, b]] of pairs.entries()) puzzles.push(await playOut(teams[i] ?? '', a, b));
    expect(puzzles.map(isDaily)).toEqual([true, false, false]);
    expect(new Set(puzzles).size).toBe(3);
  });

  it('can play again, on words new to both', async () => {
    const team = await regulars(sam, maya);
    const withAlex = await regulars(sam, alex);
    const puzzles = [await playOut(withAlex, sam, alex), await playOut(team, sam, maya)];
    for (let i = 0; i < 5; i++) {
      await Promise.all([sam.phone.again(team), maya.phone.again(team)]);
      puzzles.push(await playOut(team, sam, maya));
    }
    expect(new Set(puzzles).size).toBe(7);
    await expect(sam.phone.again(team)).rejects.toThrow('409');
  });

  it('has every game you’ve finished together, with both words, however long ago', async () => {
    const team = await pairUp(sam, maya);
    const played = [await playOut(team, sam, maya), await playOut(team, sam, maya)];
    await sam.phone.again(team);
    played.push(await playOut(team, sam, maya));

    at('2027-03-01T09:00:00Z');
    // One that's still going stays out of it, so nobody's word is given away.
    const [open] = await both(team, sam, maya);
    await (open.mine ? open.turn() : Promise.resolve());

    for (const person of [sam, maya]) {
      const { games, more } = await person.phone.past(team);
      expect(more).toBeNull();
      expect(games.map((g) => g.id)).toEqual(['extra-2', TODAY, 'extra-1']);
      expect(games.map((g) => world.puzzleOf(g.view, g.date)).reverse()).toEqual(played);
      for (const { view } of games) {
        expect(Object.values(view.words)).not.toContain(null);
        expect(view.turns.length).toBeGreaterThan(0);
      }
    }
    // A phone that has some of them is still told they're on the list, without their words.
    const { games } = await sam.phone.known(team, [TODAY, 'extra-1']);
    expect(games.map((g) => [g.id, g.view !== undefined])).toEqual([
      ['extra-2', true],
      [TODAY, false],
      ['extra-1', false],
    ]);
    await expect(alex.phone.past(team)).rejects.toThrow('401');
  });

  it('can finish last night’s game in the morning, then play the new day’s', async () => {
    const team = await regulars(sam, maya);
    const [his, hers] = await both(team, sam, maya);
    await (his.mine ? his : hers).turn();
    const { puzzle } = his;
    at('2026-12-29T09:00:00Z');
    const { yesterday } = await maya.phone.start(team);
    expect(yesterday?.date).toBe(TODAY);
    const late = await Promise.all([
      sam.phone.room(team, { date: TODAY }),
      maya.phone.room(team, { date: TODAY }),
    ]);
    expect(late[0].puzzle).toBe(puzzle);
    await finish(...late);
    expect(await playOut(team, sam, maya)).toBe(dayKey('2026-12-29'));
  });

  it('can finish an invite’s game the morning after', async () => {
    const team = await pairUp(sam, maya);
    const room = await maya.phone.play(team);
    await room.turn();
    at('2026-12-29T09:00:00Z');
    expect((await sam.phone.start(team)).yesterday).toMatchObject({ extra: 1, date: TODAY });
    await finish(
      await sam.phone.room(team, { extra: 1 }),
      await maya.phone.room(team, { extra: 1 }),
    );
    expect(await playOut(team, sam, maya)).toBe(dayKey('2026-12-29'));
  });

  it('is on another day in another time zone, without spoiling yours', async () => {
    maya.phone.timeZone = 'Asia/Tokyo';
    sam.phone.timeZone = 'America/New_York';
    const tokyo = await regulars(maya, sam);
    const newYork = await regulars(sam, alex);
    // Already the 29th in Tokyo.
    expect(await playOut(tokyo, sam, maya)).toBe(dayKey('2026-12-29'));
    expect(await playOut(newYork, sam, alex)).toBe(dayKey('2026-12-28'));
    at('2026-12-29T14:00:00Z');
    // The day's puzzle here is the one Sam has had.
    expect(isDaily(await playOut(newYork, sam, alex))).toBe(false);
  });
});

describe('another phone', () => {
  it('shares its player’s list once their teams are on it', async () => {
    const team = await regulars(sam, maya);
    const app = sam.phone.another();
    // It played on its own before it had the code.
    expect(await app.onePhone()).toBe(dayKey(TODAY));
    await sam.phone.bringTo(app);
    expect(isDaily(await playOut(team, sam, maya))).toBe(false);
    const opened = await app.opening();
    expect(await sam.phone.opening()).toBe(opened);
  });

  it('shares it too when the seat moves there with a link', async () => {
    const team = await regulars(sam, maya);
    const next = maya.phone.another();
    const link = await sam.phone.link(team);
    expect(await next.open(link)).toMatchObject({ name: 'Maya' });
    await next.join(link);
    expect((await next.teams()).map((t) => t.id)).toEqual([team]);
    const withAlex = await alex.phone.invite();
    await maya.phone.open(withAlex.link);
    await next.open(withAlex.link);
    expect(isDaily(await playOutOn(next, team))).toBe(true);
  });

  const playOutOn = async (phone: Person['phone'], team: string) => {
    const [a, b] = [await sam.phone.play(team), await phone.play(team)];
    await finish(a, b);
    return a.puzzle;
  };

  it('is told its player knows how turns go, once they have on any phone', async () => {
    const team = await pairUp(sam, maya);
    const knows = async (phone: Person['phone']) =>
      (await phone.teams()).map((t) => t.knowsTurns ?? false);
    expect(await knows(maya.phone)).toEqual([false]);
    await playOut(team, sam, maya);
    expect(await knows(maya.phone)).toEqual([true]);
    const app = maya.phone.another();
    await maya.phone.bringTo(app);
    expect(await knows(app)).toEqual([true]);
    const next = maya.phone.another();
    expect((await next.join(await sam.phone.link(team))).knowsTurns).toBe(true);
    // Someone new in that seat hasn't played, though the team has.
    await next.leave(team);
    expect((await alex.phone.join(await sam.phone.link(team))).knowsTurns).toBeUndefined();
    expect(await knows(sam.phone)).toEqual([true]);
  });

  it('is told so on a team whose games were finished before that was noted', async () => {
    const played = await regulars(sam, maya);
    const waiting = await pairUp(sam, alex);
    for (const team of [played, waiting]) delete world.team(team).knowTurns;
    expect((await maya.phone.teams())[0]?.knowsTurns).toBe(true);
    expect((await alex.phone.teams())[0]?.knowsTurns).toBeUndefined();
    expect(world.team(waiting).knowTurns).toEqual([]);
  });

  it('that met the same friend by itself becomes one team with them again', async () => {
    const team = await regulars(sam, maya);
    const app = maya.phone.another();
    const { link } = await sam.phone.invite();
    await app.join(link);
    expect(await sam.phone.teams()).toHaveLength(2);
    await maya.phone.bringTo(app);
    expect((await app.teams()).map((t) => t.id)).toEqual([team]);
    expect((await sam.phone.teams()).map((t) => t.id)).toEqual([team]);
    // The game from that invite is still there to play.
    expect((await app.play(team)).game.turns).toHaveLength(1);
  });

  it('only learns which puzzles you’ve had from a link that moves your seat', async () => {
    const team = await regulars(sam, maya);
    const mayas = world.team(team).players?.[2] ?? '';
    await world.env.PLAYERS.getByName(mayas).addSolo([{ id: '1', bests: [['stove']] }]);
    expect(await maya.phone.solo()).toHaveLength(1);
    await maya.phone.onePhone();
    const next = maya.phone.another();
    await next.join(await sam.phone.link(team));
    // Whoever opened it hasn't become Maya.
    expect(await next.solo()).toEqual([]);
    expect(await world.env.PLAYERS.getByName(mayas).whose(mayas)).toBe(mayas);
    // The day's puzzle still counts as seen.
    expect(isDaily(await playOutOn(next, team))).toBe(false);
  });

  it('shared by two of your friends doesn’t make them one person', async () => {
    const [withMaya, withAlex] = [await regulars(sam, maya), await regulars(sam, alex)];
    const tablet = world.person('Tablet').phone;
    await tablet.join(await sam.phone.link(withMaya));
    await tablet.join(await sam.phone.link(withAlex));
    // Joining Sam once more, and Sam's teams going to another phone, are when teams are made one.
    await tablet.join((await sam.phone.invite(false)).link);
    const app = sam.phone.another();
    await sam.phone.bringTo(app);
    const teams = (await app.teams()).map((t) => t.id);
    expect(teams).toEqual([withMaya, withAlex]);
    // Maya and Alex can still play each other.
    const { link } = await maya.phone.invite(false);
    expect((await alex.phone.open(link)).own).toBeUndefined();
    await alex.phone.join(link);
  });

  /** Maya's seat on two teams with Sam that became one, and a phone that only knows the one that went. */
  async function leftBehind() {
    const team = await regulars(sam, maya);
    const app = maya.phone.another();
    await app.join((await sam.phone.invite(false)).link);
    const old = app.copy();
    await maya.phone.bringTo(app);
    expect(world.team(team).moved).toBeUndefined();
    at(`${TODAY}T16:00:00Z`);
    return { team, old };
  }

  it('follows its team into another, if nobody has joined in its seat since', async () => {
    const { team, old } = await leftBehind();
    expect((await old.teams()).map((t) => t.id)).toEqual([team]);
  });

  it('stays signed out once its seat has moved, even through a team that became another', async () => {
    const { team, old } = await leftBehind();
    await maya.phone.another().join(await sam.phone.link(team));
    expect(await old.teams()).toEqual([]);
  });

  it('never gets the seat of whoever came after its player', async () => {
    const { team, old } = await leftBehind();
    await maya.phone.leave(team);
    await alex.phone.join(await sam.phone.link(team));
    expect(await old.teams()).toEqual([]);
    expect((await alex.phone.teams()).map((t) => t.id)).toEqual([team]);
  });

  it('is signed out of every game it has open when its seat moves', async () => {
    const team = await pairUp(sam, maya);
    at(`${TODAY}T16:00:00Z`);
    const app = maya.phone.another();
    const { link } = await sam.phone.invite();
    await app.open(link);
    await app.join(link);
    await maya.phone.bringTo(app);
    const rooms = [
      await maya.phone.room(team, { extra: 1 }),
      await maya.phone.room(team, { extra: 2 }),
    ];
    expect(rooms.map((r) => r.open)).toEqual([true, true]);
    await maya.phone.another().join(await sam.phone.link(team));
    expect(rooms.map((r) => r.open)).toEqual([false, false]);
  });

  it('counts one-phone play as the day’s puzzle, for whoever’s phone it is', async () => {
    const team = await regulars(sam, maya);
    expect(await sam.phone.onePhone()).toBe(dayKey(TODAY));
    // Starting it over is the same game.
    expect(await sam.phone.onePhone()).toBe(dayKey(TODAY));
    expect(isDaily(await playOut(team, sam, maya))).toBe(false);
  });

  it('plays other words on one phone once you’ve had the day’s with a partner', async () => {
    const team = await regulars(sam, maya);
    await playOut(team, sam, maya);
    const words = await sam.phone.onePhone();
    expect(isDaily(words)).toBe(false);
    expect(await sam.phone.onePhone()).toBe(words);
  });

  it('that has never been here looks like someone new, in the browser of someone who has', async () => {
    // The one gap without accounts: nothing tells the server these are the same person.
    const team = await regulars(sam, maya);
    await playOut(team, sam, maya);
    const { link, id } = await sam.phone.invite();
    const other = maya.phone.another();
    expect((await other.open(link)).own).toBeUndefined();
    await other.join(link);
    expect(await sam.phone.teams()).toHaveLength(2);
    expect(id).not.toBe(team);
  });
});

describe('teams from before players had lists', () => {
  it('bring along what each player has been given', async () => {
    const team = await regulars(sam, maya);
    const withAlex = await regulars(sam, alex);
    await playOut(team, sam, maya);
    // As it was before the change: the day's room is open, and nothing says whose list is whose.
    for (const id of [team, withAlex]) {
      const old = world.team(id);
      delete old.players;
      delete old.days;
    }
    for (const p of [sam, maya, alex]) p.phone.forgetPlayer();
    await sam.phone.teams();
    expect((await sam.phone.start(withAlex)).view).toBeNull();
    expect((await alex.phone.start(withAlex)).daily).toBe(false);
    expect(isDaily(await playOut(withAlex, sam, alex))).toBe(false);
    expect((await maya.phone.play(team)).puzzle).toBe(dayKey(TODAY));
  });
});

describe('someone who has had every puzzle', () => {
  it('gets the one they had longest ago, and never the day’s twice', async () => {
    const team = await regulars(sam, maya);
    const list = world.env.PLAYERS.getByName(world.team(team).players?.[1] ?? '');
    world.mayRepeat = true;
    for (let i = 0; i < EXTRA_COUNT; i++) {
      at(new Date(Date.UTC(2026, 11, 28, 15, 1, (i + 1) % EXTRA_COUNT)).toISOString());
      await list.hold(ownKey(i), 'long ago');
    }
    at('2026-12-28T20:00:00Z');
    expect(await playOut(team, sam, maya)).toBe(dayKey(TODAY));
    const withAlex = await pairUp(sam, alex, false);
    // The last one in the pool has the earliest time. The ones kept for invites aren't for this.
    expect(await playOut(withAlex, sam, alex)).toBe(ownKey(EXTRA_COUNT - 1));
  });
});
