import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeResponse, FakeSocket, FakeSocketPair } from './testing/cloudflare';
import { seeded, World } from './testing/players';

vi.mock('../../../data/puzzles.json', async () => ({
  default: (await import('./testing/puzzles')).madeUp(),
}));

const TODAY = '2026-12-28';
let world: World;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  vi.stubGlobal('Response', FakeResponse);
  vi.stubGlobal('WebSocketPair', FakeSocketPair);
  vi.stubGlobal('WebSocket', FakeSocket);
  world = new World(seeded(1));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Counting games with the bot', () => {
  it('adds up a player’s day', async () => {
    const { phone } = world.person('Sam');
    expect(await phone.countBot({ started: true, over: null })).toBe(200);
    await phone.countBot({ started: false, over: { won: true, turns: 8 } });
    await phone.countBot({ started: true, over: { won: false, turns: 1 } });
    await world.person('Maya').phone.countBot({ started: true, over: null });
    expect((await world.metrics(TODAY)).bot).toMatchObject({
      people: 2,
      playedToday: 2,
      started: 3,
      finished: 2,
      solved: { count: 1, of: 2 },
      averageTurns: 8,
    });
  });

  it('turns down what couldn’t have happened, and counts nothing', async () => {
    const { phone } = world.person('Sam');
    for (const game of [
      {},
      { started: false, over: null },
      { started: true, over: { won: true } },
      { started: true, over: { won: true, turns: 0 } },
      { started: true, over: { won: true, turns: 1.5 } },
      { started: true, over: { won: true, turns: 100 } },
    ]) {
      expect(await phone.countBot(game)).toBe(400);
    }
    expect((await world.metrics(TODAY)).bot.people).toBe(0);
    expect(phone.hasCookie).toBe(false);
  });
});
