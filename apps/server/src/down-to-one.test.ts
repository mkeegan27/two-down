import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeResponse, FakeSocket, FakeSocketPair } from './testing/cloudflare';
import { seeded, World, type Person } from './testing/players';

vi.mock('../../../data/puzzles.json', async () => ({
  default: (await import('./testing/puzzles')).madeUp(),
}));

const DOLPHIN = { id: '1', bests: [['thread', 'phone'], ['hold']] };

let world: World;
let sam: Person;
let maya: Person;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T15:00:00Z'));
  vi.stubGlobal('Response', FakeResponse);
  vi.stubGlobal('WebSocketPair', FakeSocketPair);
  vi.stubGlobal('WebSocket', FakeSocket);
  world = new World(seeded(1));
  sam = world.person('Sam');
  maya = world.person('Maya');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Down to one scores', () => {
  it('are kept for the player who sent them', async () => {
    const { status, kept } = await sam.phone.clear(DOLPHIN);
    expect(status).toBe(200);
    expect(kept).toEqual([{ ...DOLPHIN, word: 'dolphin' }]);
    expect(await sam.phone.solo()).toEqual(kept);
    expect(await maya.phone.solo()).toEqual([]);
  });

  it('aren’t a reason to give someone a cookie until there is one', async () => {
    expect(await sam.phone.solo()).toEqual([]);
    expect(sam.phone.hasCookie).toBe(false);
    await sam.phone.clear(DOLPHIN);
    expect(sam.phone.hasCookie).toBe(true);
  });

  it('only get better', async () => {
    await sam.phone.clear({ id: '1', bests: [['hold']] });
    await sam.phone.clear({ id: '1', bests: [['another']] });
    expect((await sam.phone.solo())[0]?.bests.at(-1)).toEqual(['hold']);
  });

  it('are left out if the hints don’t do what they say', async () => {
    const wrong = [
      { id: '1', bests: [['thread']] }, // leaves others
      { id: '1', bests: [['dolphins']] },
      { id: '1', bests: [['zzzzq']] },
      { id: '1', bests: [[]] },
      { id: '99999', bests: [['hold']] },
      { id: 'constructor', bests: [['hold']] },
    ];
    for (const words of wrong) expect((await sam.phone.clear(words)).status).toBe(422);
    expect(sam.phone.hasCookie).toBe(false);
    expect((await sam.phone.clear(...wrong, DOLPHIN)).kept).toHaveLength(1);
  });

  it('take a few words at a time', async () => {
    const many = Array.from({ length: 21 }, () => DOLPHIN);
    expect((await sam.phone.clear(...many)).status).toBe(400);
  });

  it('never say what a word is before the daily has had it', async () => {
    // The made-up schedule's first word is all Bs, so these leave nothing else.
    const first = { id: 'day1', bests: [['ebb', 'bib']] };
    vi.setSystemTime(new Date('2026-12-04T23:00:00Z'));
    const early = await sam.phone.clear(first);
    expect(early.status).toBe(422);
    expect(early.kept).toBeUndefined();
    vi.setSystemTime(new Date('2026-12-05T01:00:00Z'));
    expect((await sam.phone.clear(first)).kept).toHaveLength(1);
  });

  it('count each word once, and each player for the day', async () => {
    expect(await sam.phone.countPlay('hint')).toBe(200);
    await sam.phone.clear(DOLPHIN);
    await sam.phone.clear({ id: '1', bests: [['hold']] });
    expect(await maya.phone.countPlay('guess')).toBe(200);
    expect(await maya.phone.countPlay('nothing')).toBe(400);
    const [hint, cleared, guess, ...more] = world.counted;
    const none = { date: '2026-12-28', played: 0, guessed: 0, cleared: 0, inOne: 0 };
    expect(hint).toMatchObject({ ...none, played: 1 });
    expect(cleared).toMatchObject({ ...none, played: 1, cleared: 1, inOne: 1 });
    expect(guess).toMatchObject({ ...none, guessed: 1 });
    expect(more).toEqual([]);
    expect(cleared?.player).toBe(hint?.player);
    expect(guess?.player).not.toBe(hint?.player);
  });

  it('come together when two phones turn out to be one player’s', async () => {
    const { link } = await sam.phone.invite();
    await maya.phone.join(link);
    const app = sam.phone.another();
    await sam.phone.clear({ id: '1', bests: [['another']] });
    await app.clear({ id: '2', bests: [['have']] }, { id: '1', bests: [['hold']] });
    await sam.phone.bringTo(app);

    const scores = await sam.phone.solo();
    expect(await app.solo()).toEqual(scores);
    expect(new Map(scores.map((w) => [w.id, w.bests]))).toEqual(
      new Map([
        ['1', [['another'], ['hold']]],
        ['2', [['have']]],
      ]),
    );
    // And they stay together.
    await app.clear({ id: '2', bests: [['cat']] });
    expect(await sam.phone.solo()).toEqual(await app.solo());
  });
});
