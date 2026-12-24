import type { AnsweredHint, GameSummary } from '@two-down/game';
import { expect, test, vi } from 'vitest';
import { createTeam } from './teams';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown,
    ) {}
  },
}));

const { Team } = await import('./objects');

const BEST: AnsweredHint = {
  hint: { kind: 'hint', seat: 1, word: 'hare', colors: ['green', 'green', 'green', 'yellow'] },
  placed: 3,
  found: 1,
  steps: 7,
  answer: 'harvest',
};

/** A finished game, as its room sums it up today. */
const played = (date: string): GameSummary => ({
  date,
  result: 'won',
  turns: 5,
  solvedOn: { 1: 5, 2: 4 },
  misses: { 1: 1, 2: 0 },
  hints: { 1: 1, 2: 1 },
  best: { seat: 1, steps: 7 },
});

test('fills in whose hint was best in games finished before it was kept, once', async () => {
  const { best, ...before } = played('2026-12-18');
  expect(best).toBeDefined();
  const team = createTeam({
    id: 'team-id-16-chars',
    name: 'Sam',
    timeZone: 'UTC',
    tokenHash: 'hash',
    inviteSecret: 'secret',
    now: Date.parse('2026-12-18T08:00:00Z'),
  });
  // As left by the release before: stats already opened, and no word on the best hint.
  const data = new Map<string, unknown>([
    ['team', team],
    ['backfilled', true],
    ['counted', true],
    ['game:2026-12-18', before],
  ]);
  const storage = {
    get: (key: string) => Promise.resolve(data.get(key)),
    put: (key: string, value: unknown) => Promise.resolve(void data.set(key, value)),
    list: ({ prefix }: { prefix: string }) =>
      Promise.resolve(new Map([...data].filter(([key]) => key.startsWith(prefix)))),
  };
  const summary = vi.fn((room: string) =>
    Promise.resolve(room.endsWith('2026-12-18') ? played('2026-12-18') : null),
  );
  const env = {
    ROOMS: {
      getByName: (room: string) => ({
        summary: () => summary(room),
        bestHint: () => Promise.resolve(room.endsWith('2026-12-18') ? BEST : null),
      }),
    },
    METRICS: { getByName: () => ({ count: () => Promise.resolve() }) },
  };
  const ctx = {
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: (run: () => Promise<void>) => run(),
  };
  const object = new Team(ctx as never, env as never);

  const stats = await object.stats('2026-12-19');
  expect(stats?.pair).toMatchObject({ played: 1, won: 1 });
  expect(stats?.players[1].bestHints).toBe(1);
  expect(stats?.players[2].bestHints).toBe(0);
  // The hint itself comes from that day's room.
  expect(stats?.bestHint).toEqual(BEST);

  // The rooms are only asked once.
  const asked = summary.mock.calls.length;
  await object.stats('2026-12-19');
  expect(summary).toHaveBeenCalledTimes(asked);
});
