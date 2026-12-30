import type { SameLetterView } from '@two-down/lab';
import type { SlotView } from '@two-down/pair';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { LabRoom } from './lab.ts';
import { labRoomName } from './referee.ts';
import { FakeResponse, FakeSocketPair, type FakeSocket } from './testing/cloudflare.ts';
import { World } from './testing/players.ts';

const GAME = 'same-letter';

beforeAll(() => {
  vi.stubGlobal('WebSocket', { OPEN: 1 });
  vi.stubGlobal('WebSocketPair', FakeSocketPair);
  vi.stubGlobal('Response', FakeResponse);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

async function pair() {
  const world = new World();
  const sam = world.person('Sam').phone;
  const maya = world.person('Maya').phone;
  const { id, link } = await sam.invite(false);
  await maya.join(link);
  return { world, sam, maya, id };
}

function open(line: FakeSocket | number): FakeSocket {
  if (typeof line === 'number') throw new Error(`Turned away: ${line}`);
  return line;
}

const last = (line: FakeSocket) => line.inbox.at(-1) as SlotView<SameLetterView>;
/** Runs the team's alarm, which tidies its rooms once someone has left. */
const tidy = (world: World, id: string) =>
  (world.env.TEAMS.getByName(id) as unknown as { alarm: () => Promise<void> }).alarm();
/** Long enough for everything sent to arrive. */
const quiet = () => new Promise((done) => setTimeout(done, 20));
const send = async (line: FakeSocket, message: object) => {
  line.send(JSON.stringify(message));
  await quiet();
};

describe('a game in the lab', () => {
  it('is played with the team a pair already has', async () => {
    const { sam, maya, id } = await pair();
    const one = open(await sam.lab(GAME, id));
    const two = open(await maya.lab(GAME, id));
    await quiet();
    expect(last(one)).toMatchObject({
      seat: 1,
      n: 1,
      next: 'either',
      team: { names: { 1: 'Sam', 2: 'Maya' }, online: { 1: true, 2: true } },
    });
    const [a = '', b = ''] = last(one).view.letters;

    await send(one, { type: 'move', n: 1, move: { pick: a } });
    expect(last(two)).toMatchObject({ next: 2, view: { partnerPicked: true } });
    // The one thing Maya's phone must never be sent.
    expect(JSON.stringify(two.inbox.slice(-1))).not.toContain(`"pick":"${a}"`);

    await send(one, { type: 'move', n: 1, move: { pick: b } });
    expect(one.inbox.at(-1)).toEqual({ type: 'refused', reason: 'not-your-move' });
    await send(two, { type: 'move', n: 1, move: { pick: a } });
    expect(last(one)).toMatchObject({ next: 'over', view: { rounds: [{ yours: a, theirs: a }] } });

    await send(two, { type: 'again', n: 1 });
    expect(last(one)).toMatchObject({ n: 2, next: 'either', view: { rounds: [] } });
    // Sam tapped it too, a moment later.
    await send(one, { type: 'again', n: 1 });
    expect(one.inbox.at(-1)).toEqual({ type: 'refused', reason: 'old-game' });
  });

  it('turns away anyone without a partner on the team, and games there aren’t', async () => {
    const { world, sam, id } = await pair();
    const stranger = world.person('Lee').phone;
    expect(await stranger.lab(GAME, id)).toBe(401);
    const { id: alone } = await stranger.invite(false);
    expect(await stranger.lab(GAME, alone)).toBe(409);
    expect(await sam.lab('constructor', id)).toBe(404);
    expect(await sam.lab('no-such-game', id)).toBe(404);
  });

  it('forgets a player who leaves the team, and goes once both have', async () => {
    const { world, sam, maya, id } = await pair();
    const one = open(await sam.lab(GAME, id));
    open(await maya.lab(GAME, id));
    expect(world.team(id).lab).toEqual([GAME]);
    const room = labRoomName(id, GAME);
    expect(world.stored('LAB', room, 'names')).toEqual({ 1: 'Sam', 2: 'Maya' });

    await maya.leave(id);
    await tidy(world, id);
    expect(world.stored('LAB', room, 'names')).toEqual({ 1: 'Sam', 2: null });
    await quiet();
    expect(last(one).team.names[2]).toBeNull();

    await sam.leave(id);
    await tidy(world, id);
    expect(world.stored('LAB', room, 'room')).toBeUndefined();
    expect(world.stored('LAB', room, 'names')).toBeUndefined();
  });

  it('closes on the old phone when a seat moves to a new one', async () => {
    const { sam, maya, id } = await pair();
    const old = open(await maya.lab(GAME, id));
    await maya.another().join(await sam.link(id));
    await quiet();
    expect(old.inbox.at(-1)).toEqual({ type: 'seat-moved' });
    expect(await maya.lab(GAME, id)).toBe(401);
  });

  it('starts over when its rules have changed, and isn’t there once it’s gone from the lab', async () => {
    const wake = async (stored: object) => {
      const world = new World();
      const data = new Map<string, unknown>([['room', stored]]);
      const ctx = {
        storage: { get: (key: string) => Promise.resolve(data.get(key)) },
        blockConcurrencyWhile: (run: () => Promise<void>) => run(),
      };
      const room = new LabRoom(ctx as unknown as DurableObjectState, world.env);
      await quiet();
      return (room as unknown as { game: object | null }).game;
    };
    const old = { name: GAME, teamId: 'team', n: 4, version: 0, state: 'from other rules' };
    expect(await wake(old)).toMatchObject({ teamId: 'team', n: 5, state: { rounds: [{}] } });
    expect(await wake({ ...old, name: 'gone' })).toBeNull();
  });
});
