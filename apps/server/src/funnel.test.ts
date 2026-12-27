import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cameBackOn, funnelReport, newVisitor, oneVisitor, reach, type VisitorRow } from './funnel';
import { metricsReport } from './metrics';
import { metricsPage } from './metrics-page';
import { FakeResponse, FakeSocket, FakeSocketPair } from './testing/cloudflare';
import { finish, World, type Person } from './testing/players';
import { isBot } from './visits-live';

vi.mock('../../../data/puzzles.json', async () => ({
  default: (await import('./testing/puzzles')).madeUp(),
}));

const visitor = (more: Partial<VisitorRow> = {}): VisitorRow => ({
  ...newVisitor('a', '2027-01-01', 0, 0),
  ...more,
});

describe('a row in the funnel', () => {
  it('keeps the first day a game was finished', () => {
    const once = reach(visitor(), { step: 'finished', date: '2027-01-02' });
    expect(once.finished).toBe('2027-01-02');
    expect(reach(once, { step: 'finished', date: '2027-01-05' })).toBe(once);
  });

  it('counts coming back on exactly the next day and the seventh', () => {
    const row = visitor({ finished: '2027-01-02' });
    expect(cameBackOn(row, '2027-01-02')).toBe(row);
    expect(cameBackOn(row, '2027-01-03')).toMatchObject({ nextDay: 1, weekLater: 0 });
    expect(cameBackOn(row, '2027-01-04')).toBe(row);
    expect(cameBackOn(row, '2027-01-09')).toMatchObject({ nextDay: 0, weekLater: 1 });
    const unfinished = visitor();
    expect(cameBackOn(unfinished, '2027-01-02')).toBe(unfinished);
  });

  it('keeps how someone first came, and the furthest either of their two got', () => {
    const first = visitor({ invited: 1, joined: 1, finished: '2027-01-04' });
    const later = visitor({ landed: '2027-01-03', turns: 1, finished: '2027-01-03', nextDay: 1 });
    const both = visitor({
      player: 'z',
      invited: 1,
      joined: 1,
      turns: 1,
      finished: '2027-01-03',
      nextDay: 1,
    });
    expect(oneVisitor('z', first, later)).toEqual(both);
    expect(oneVisitor('z', later, first)).toEqual(both);
  });
});

describe('funnelReport', () => {
  it('has nothing to say before anyone comes', () => {
    expect(metricsPage(metricsReport([], [], '2027-01-20'))).not.toMatch(/NaN|undefined|null/);
  });

  it('counts each step out of the one before, and coming back only once that day is over', () => {
    const { own, invited } = funnelReport(
      [
        { date: '2027-01-01', invited: 0, people: 6 },
        { date: '2027-01-02', invited: 0, people: 4 },
        { date: '2027-01-02', invited: 1, people: 3 },
      ],
      [
        visitor(),
        visitor({ joined: 1 }),
        visitor({ joined: 1, turns: 1 }),
        // Solved it on their first turn: they've still been through the step before.
        visitor({ finished: '2027-01-19' }),
        visitor({ joined: 1, turns: 1, finished: '2027-01-18', nextDay: 1 }),
        visitor({ joined: 1, turns: 1, finished: '2027-01-02', weekLater: 1 }),
        visitor({ invited: 1, joined: 1 }),
      ],
      '2027-01-20',
    );
    expect(own).toEqual({
      landed: 10,
      started: { count: 6, of: 10 },
      joined: { count: 5, of: 6 },
      turns: { count: 4, of: 5 },
      finished: { count: 3, of: 4 },
      nextDay: { count: 1, of: 2 },
      weekLater: { count: 1, of: 1 },
    });
    expect(invited).toMatchObject({ landed: 3, started: { count: 1, of: 3 } });
  });
});

describe('isBot', () => {
  it('knows programs that say what they are, and no phones', () => {
    for (const name of [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'facebookexternalhit/1.1',
      'WhatsApp/2.23.20.0',
      'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/130.0.0.0 Safari/537.36',
      null,
    ]) {
      expect(isBot(name)).toBe(true);
    }
    for (const name of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 13; CUBOT X70) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
    ]) {
      expect(isBot(name)).toBe(false);
    }
  });
});

describe('the funnel, played', () => {
  let world: World;
  let sam: Person;
  let maya: Person;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T15:00:00Z') });
    vi.stubGlobal('Response', FakeResponse);
    vi.stubGlobal('WebSocketPair', FakeSocketPair);
    vi.stubGlobal('WebSocket', FakeSocket);
    world = new World();
    sam = world.person('Sam');
    maya = world.person('Maya');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Counts go on in the background, so waits until the page says so. */
  const reads = (today: string, funnel: object) =>
    vi.waitFor(async () => {
      expect((await world.metrics(today)).funnel).toMatchObject(funnel);
    });

  it('follows two people from their first visit to coming back', async () => {
    await sam.phone.visit({ isNew: true });
    // Only looking: one more in the count, and no row for them.
    await world.person('Alex').phone.visit({ isNew: true });
    await world.person('Robot').phone.visit({ isNew: true, userAgent: 'Googlebot/2.1' });
    // Reloading, with the phone's own memory blocked.
    await sam.phone.visit({ isNew: true });
    await reads('2026-12-28', { own: { landed: 2, started: { count: 0, of: 2 } } });

    const { link, id } = await sam.phone.invite();
    await reads('2026-12-28', { own: { started: { count: 1 }, joined: { count: 0 } } });

    await maya.phone.visit({ isNew: true, invited: true });
    await maya.phone.join(link);
    await reads('2026-12-28', {
      own: { joined: { count: 1 }, turns: { count: 0 } },
      invited: { landed: 1, started: { count: 1 }, joined: { count: 1 } },
    });

    const [s, m] = [await sam.phone.play(id), await maya.phone.play(id)];
    // Sam's first hint came with the invite.
    await m.turn();
    await s.reach(2);
    await s.turn();
    await reads('2026-12-28', { own: { turns: { count: 1 } }, invited: { turns: { count: 0 } } });
    await m.reach(3);
    await finish(s, m);
    await reads('2026-12-28', {
      own: { finished: { count: 1 }, nextDay: { of: 0 } },
      invited: { finished: { count: 1 } },
    });

    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'));
    await sam.phone.visit();
    vi.setSystemTime(new Date('2027-01-04T15:00:00Z'));
    await maya.phone.visit();
    await reads('2027-01-05', {
      own: { nextDay: { count: 1, of: 1 }, weekLater: { count: 0, of: 1 } },
      invited: { nextDay: { count: 0, of: 1 }, weekLater: { count: 1, of: 1 } },
    });
  });

  it('leaves out someone who was playing before it began', async () => {
    const { link } = await sam.phone.invite();
    await sam.phone.visit({ isNew: true });
    await maya.phone.join(link);
    const { landed, visitors } = await world.rows();
    expect([landed, visitors]).toEqual([[], []]);
  });

  it('stays one person when their Home Screen app takes their teams', async () => {
    await sam.phone.visit({ isNew: true });
    const { link, id } = await sam.phone.invite();
    await maya.phone.join(link);
    const app = sam.phone.another();
    await app.visit();
    await sam.phone.bringTo(app);

    const [s, m] = [await app.play(id), await maya.phone.play(id)];
    await finish(s, m);
    await reads('2026-12-28', { own: { landed: 1, finished: { count: 1 } } });
    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'));
    await app.visit();
    await reads('2026-12-30', { own: { started: { count: 1 }, nextDay: { count: 1, of: 1 } } });
    expect((await world.rows()).visitors).toHaveLength(1);
  });
});
