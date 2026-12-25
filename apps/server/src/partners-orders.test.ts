import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TeamInfo } from '@two-down/game';
import { FakeResponse, FakeSocket, FakeSocketPair } from './testing/cloudflare';
import { finish, seeded, World, type Person } from './testing/players';

vi.mock('../../../data/puzzles.json', async () => ({
  default: (await import('./testing/puzzles')).madeUp(),
}));

/**
 * What `partners.test.ts` checks case by case, over every order there is: each
 * short run of steps, one after another, and then long random runs where
 * several people act at the same moment. `Person.see` throws if anyone is ever
 * shown a puzzle in two different games. Both go deeper when asked, as with
 * `ORDER_STEPS=5 ORDER_RUNS=3000 pnpm vitest run partners-orders`.
 */
const { env } = globalThis.process as { env: Record<string, string | undefined> };
const STEPS = Number(env.ORDER_STEPS ?? 3);
const RUNS = Number(env.ORDER_RUNS ?? 60);
const PARTS = 4;

const NAMES = ['Sam', 'Maya', 'Alex'];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('Response', FakeResponse);
  vi.stubGlobal('WebSocketPair', FakeSocketPair);
  vi.stubGlobal('WebSocket', FakeSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const startOver = () => vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
const later = (hours: number) => vi.setSystemTime(Date.now() + hours * 3_600_000);

/** The team two people are on, or null. Throws if they've ended up on two. */
async function shared(a: Person, b: Person): Promise<string | null> {
  const [hers, his] = [await a.phone.teams(), await b.phone.teams()];
  const both = hers.filter((t) => his.some((o) => o.id === t.id && o.seat !== t.seat));
  if (both.length > 1) throw new Error(`${a.name} and ${b.name} are on ${both.length} teams`);
  return both[0]?.id ?? null;
}

/** Plays whatever these two have next, to the end. False if they aren't on a team. */
async function playOut(a: Person, b: Person): Promise<boolean> {
  const team = await shared(a, b);
  if (team === null) return false;
  const [one, two] = [await a.phone.play(team), await b.phone.play(team)];
  expect(one.puzzle).toBe(two.puzzle);
  if (!one.over) await finish(one, two);
  one.close();
  two.close();
  return true;
}

/** Whether an answer is one of the app's own: a used link, too many teams and so on. */
const expected = (error: unknown) => error instanceof Error && /: 4(03|09|10)$/.test(error.message);

async function allow<T>(doing: Promise<T>): Promise<T | null> {
  try {
    return await doing;
  } catch (error) {
    if (expected(error)) return null;
    throw error;
  }
}

/** Fails a run that never ends: two objects, each waiting for the other. */
async function soon<T>(doing: Promise<T>): Promise<T> {
  const timer: { id?: ReturnType<typeof setTimeout> } = {};
  const stuck = new Promise<never>((_, reject) => {
    timer.id = setTimeout(() => {
      reject(new Error('Nothing is moving'));
    }, 20_000);
  });
  try {
    return await Promise.race([doing, stuck]);
  } finally {
    if (timer.id) clearTimeout(timer.id);
  }
}

/** One step: who it's about, and what they do. False if there was nothing to do. */
interface Step {
  who: number[];
  name: string;
  run: (people: Person[], links: Map<number, string>) => Promise<boolean>;
}

const steps: Step[] = [0, 1, 2].flatMap((i): Step[] => {
  const others = [0, 1, 2].filter((j) => j !== i);
  return [
    ...[true, false].map((hint) => ({
      who: [i],
      name: `${NAMES[i]} makes ${hint ? 'an invite' : 'a plain link'}`,
      run: async (people: Person[], links: Map<number, string>) => {
        const sent = await people[i]?.phone.invite(hint);
        if (sent) links.set(i, sent.link);
        return true;
      },
    })),
    ...others.map((j) => ({
      who: [j, i],
      name: `${NAMES[i]} joins ${NAMES[j]}`,
      run: async (people: Person[], links: Map<number, string>) => {
        const link = links.get(j);
        if (link === undefined) return false;
        await people[i]?.phone.open(link);
        await allow(people[i]?.phone.join(link) ?? Promise.resolve(null));
        return true;
      },
    })),
    ...others
      .filter((j) => j > i)
      .map((j) => ({
        who: [i, j],
        name: `${NAMES[i]} and ${NAMES[j]} play`,
        run: async (people: Person[]) => {
          const [a, b] = [people[i], people[j]];
          return !!a && !!b && playOut(a, b);
        },
      })),
    {
      who: [i],
      name: `${NAMES[i]} plays on one phone`,
      run: async (people: Person[]) => {
        await people[i]?.phone.onePhone();
        return true;
      },
    },
  ];
});

/** Everyone in the order they first come up, so the same story isn't told twice with names swapped. */
function inOrder(path: readonly Step[]): boolean {
  const met = [...new Set(path.flatMap((s) => s.who))];
  return met.every((who, i) => who === i);
}

it.each(Array.from({ length: PARTS }, (_, i) => i))(
  `never repeats a puzzle in any order of ${STEPS} steps (part %i)`,
  async (part) => {
    let tried = 0;
    let number = 0;
    const explore = async (path: Step[]): Promise<void> => {
      if (path.length === 2 && number++ % PARTS !== part) return;
      if (path.length > 0) {
        startOver();
        const world = new World(seeded(1));
        const people = NAMES.map((n) => world.person(n));
        const links = new Map<number, string>();
        let did = true;
        try {
          for (const step of path) did = await soon(step.run(people, links));
          // The last step had nothing to do, so whatever comes after has been tried without it.
          if (!did) return;
          if (path.length === STEPS) {
            for (const [a, b] of [
              [0, 1],
              [1, 2],
              [0, 2],
            ] as const) {
              const [x, y] = [people[a], people[b]];
              // Twice, so the day's game comes up after an invite's.
              if (x && y && (await playOut(x, y))) await playOut(x, y);
            }
            tried++;
          }
        } catch (error) {
          throw new Error(path.map((s) => s.name).join(', then '), { cause: error });
        }
      }
      if (path.length === STEPS) return;
      for (const step of steps) if (inOrder([...path, step])) await explore([...path, step]);
    };
    await explore([]);
    expect(tried).toBeGreaterThan(20);
  },
  3_600_000,
);

/** What one person does in a random run, at the same moment as everyone else. */
async function act(me: Person, links: string[], random: () => number): Promise<string> {
  const { phone } = me;
  const pick = <T>(from: readonly T[]) => from[Math.floor(random() * from.length)];
  const roll = random();
  if (roll < 0.15) {
    const hint = random() < 0.7;
    const sent = await allow(phone.invite(hint));
    if (sent) links.push(sent.link);
    return hint ? 'makes an invite' : 'makes a plain link';
  }
  if (roll < 0.45) {
    const link = pick(links);
    if (link === undefined) return 'waits';
    const peeked = await allow(phone.open(link));
    if (random() < 0.8 && peeked && !peeked.own && !peeked.joined) await allow(phone.join(link));
    return `opens link ${links.indexOf(link)}`;
  }
  if (roll < 0.5) {
    await phone.onePhone();
    return 'plays on one phone';
  }
  const team: TeamInfo | undefined = pick(await phone.teams());
  if (!team) return 'has nobody';
  if (roll < 0.55) {
    await allow(phone.again(team.id));
    return 'plays again';
  }
  if (roll < 0.65) {
    await allow(phone.start(team.id));
    return 'looks at the start screen';
  }
  const room = await allow(phone.play(team.id)).catch((error: unknown) => {
    // It became part of another team between the two questions. The app asks again.
    if (error instanceof Error && error.message === 'Not on that team') return null;
    throw error;
  });
  if (room?.mine && !room.moved && team.names[team.seat === 1 ? 2 : 1] !== null) {
    await room.turn(random() < 0.6);
  }
  room?.close();
  return 'takes a turn';
}

it.each(Array.from({ length: PARTS }, (_, i) => i))(
  'never repeats a puzzle when several people act at once (part %i)',
  async (part) => {
    for (let seed = part + 1; seed <= RUNS; seed += PARTS) {
      startOver();
      const random = seeded(seed);
      const world = new World(random);
      const people = [...NAMES, 'Kim'].map((n) => world.person(n));
      const links: string[] = [];
      const story: string[] = [];
      try {
        for (let round = 0; round < 25; round++) {
          const doing = await soon(
            Promise.all(
              people.map(async (p) =>
                random() < 0.7 ? `${p.name} ${await act(p, links, random)}` : '',
              ),
            ),
          );
          story.push(doing.filter(Boolean).join(' + '));
          if (random() < 0.1) later(9);
        }
        // However it went, any two of them can still play, on one team.
        for (const a of people)
          for (const b of people) if (a.name < b.name) await soon(playOut(a, b));
      } catch (error) {
        throw new Error(`Run ${seed}:\n${story.join('\n')}`, { cause: error });
      }
    }
  },
  3_600_000,
);
