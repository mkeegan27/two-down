import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { TeamView } from '../room.ts';
import type { Seat } from '../seat.ts';
import { claimSeat, createPair, type PairRecord } from '../server/team.ts';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown,
    ) {}
  },
}));

const { PairRoom } = await import('./room.ts');
const { PairTeam } = await import('./team.ts');

/** As much of a Durable Object's storage and sockets as these classes use. */
function fakeState(sockets: FakeSocket[] = [], data = new Map<string, unknown>()) {
  let alarm: number | null = null;
  const storage = {
    get: (key: string) => Promise.resolve(data.get(key)),
    put: (key: string | object, value?: unknown) => {
      const entries = typeof key === 'string' ? [[key, value] as const] : Object.entries(key);
      for (const [k, v] of entries) data.set(k, structuredClone(v));
      return Promise.resolve();
    },
    delete: (key: string) => Promise.resolve(data.delete(key)),
    deleteAll: () => {
      data.clear();
      return Promise.resolve();
    },
    setAlarm: (at: number) => {
      alarm = at;
      return Promise.resolve();
    },
  };
  const ctx = {
    storage,
    getWebSockets: () => sockets,
    blockConcurrencyWhile: (run: () => Promise<void>) => run(),
  };
  return { ctx: ctx as unknown as DurableObjectState, data, alarm: () => alarm };
}

class FakeSocket {
  readyState = 1;
  sent: unknown[] = [];
  private attached: unknown;
  constructor(seat: Seat) {
    this.attached = { seat, address: `phone-${seat}` };
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  serializeAttachment(value: unknown) {
    this.attached = value;
  }
  deserializeAttachment() {
    return this.attached;
  }
}

interface TapView {
  type: 'taps';
  yours: number;
  theirs: number;
  team: TeamView;
}

/** A game with no turns: both players tap whenever they like. */
class TapRoom extends PairRoom<
  { blocked?: string },
  Record<Seat, number>,
  { seat: Seat; names: TeamView['names'] },
  { type: 'tap' | 'hover' },
  TapView
> {
  protected override begin() {
    return { 1: 0, 2: 0 };
  }
  protected override read(data: string) {
    if (data === 'tap' || data === 'hover') return { type: data } as const;
    return data === 'hide' ? { type: 'looking' as const, here: false } : null;
  }
  protected override async play(game: Record<Seat, number>, seat: Seat) {
    await this.save({ ...game, [seat]: game[seat] + 1 });
    this.broadcast();
  }
  protected override passing(message: { type: string }) {
    return message.type === 'hover';
  }
  protected override viewMessage(game: Record<Seat, number>, seat: Seat, team: TeamView) {
    return { type: 'taps' as const, yours: game[seat], theirs: game[seat === 1 ? 2 : 1], team };
  }
  protected override mayMessage(address: string) {
    return Promise.resolve(address !== this.env.blocked);
  }
}

const NAMES = { 1: 'Sam', 2: 'Maya' };

async function tapRoom(names: TeamView['names'] = NAMES, env: { blocked?: string } = {}) {
  const sam = new FakeSocket(1);
  const maya = new FakeSocket(2);
  const state = fakeState([sam, maya]);
  const room = new TapRoom(state.ctx, env);
  await Promise.resolve();
  await room.open({ 1: 0, 2: 0 }, names);
  const from = (phone: FakeSocket, data: string) =>
    room.webSocketMessage(phone as unknown as WebSocket, data);
  return { room, sam, maya, from, ...state };
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', { OPEN: 1 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('a room lets both players move at any time, and sends each their own view', async () => {
  const { sam, maya, from, data } = await tapRoom();
  await from(sam, 'tap');
  await from(sam, 'tap');
  await from(maya, 'tap');
  const team = { names: NAMES, online: { 1: true, 2: true } };
  expect(sam.sent.at(-1)).toEqual({ type: 'taps', yours: 2, theirs: 1, team });
  expect(maya.sent.at(-1)).toEqual({ type: 'taps', yours: 1, theirs: 2, team });
  expect(data.get('room')).toEqual({ 1: 2, 2: 1 });
});

test('a room says who has the game in front of them', async () => {
  const { sam, maya, from } = await tapRoom();
  await from(maya, 'hide');
  expect(sam.sent.at(-1)).toMatchObject({ team: { online: { 1: true, 2: false } } });
  const told = sam.sent.length;
  await from(maya, 'hide');
  expect(sam.sent).toHaveLength(told);
});

test('a room turns away what it can’t read, a flood, and a move with no partner', async () => {
  const { sam, maya, from } = await tapRoom(NAMES, { blocked: 'phone-2' });
  await from(sam, 'nonsense');
  expect(sam.sent).toEqual([{ type: 'refused', reason: 'bad-message' }]);
  await from(maya, 'tap');
  expect(maya.sent).toEqual([{ type: 'refused', reason: 'too-fast' }]);
  // One that only matters in the moment is dropped, without a word.
  await from(maya, 'hover');
  expect(maya.sent).toHaveLength(1);

  const alone = await tapRoom({ 1: 'Sam', 2: null });
  await alone.from(alone.sam, 'hover');
  expect(alone.sam.sent).toEqual([]);
  await alone.from(alone.sam, 'tap');
  expect(alone.sam.sent).toEqual([{ type: 'refused', reason: 'waiting-for-partner' }]);
  expect(alone.data.get('room')).toEqual({ 1: 0, 2: 0 });
});

test('a room signs out a seat’s old phone, and drops a player who leaves', async () => {
  const { room, sam, maya } = await tapRoom();
  room.signOut(1);
  expect(sam.sent).toEqual([{ type: 'seat-moved' }]);
  expect(sam.readyState).toBe(3);
  await room.playerLeft({ 1: 'Sam', 2: null });
  expect(maya.readyState).toBe(3);
});

test('a room comes back from storage as it was', async () => {
  const before = await tapRoom();
  await before.from(before.sam, 'tap');
  const maya = new FakeSocket(2);
  const woken = new TapRoom(fakeState([maya], before.data).ctx, {});
  await new Promise((done) => setTimeout(done));
  await woken.webSocketMessage(maya as unknown as WebSocket, 'tap');
  expect(maya.sent.at(-1)).toMatchObject({ yours: 1, theirs: 1, team: { names: NAMES } });
});

const DAY = 24 * 60 * 60 * 1000;

class PlainTeam extends PairTeam<{ rooms: number }, PairRecord> {
  tidied: string[] = [];
  failing = false;
  create(team: PairRecord) {
    return this.start(team);
  }
  protected override roomNames() {
    return Array.from({ length: this.env.rooms }, (_, i) => `room-${i}`);
  }
  protected override room(name: string) {
    const note = (what: string) => {
      if (this.failing) return Promise.reject(new Error('unreachable'));
      this.tidied.push(`${what} ${name}`);
      return Promise.resolve();
    };
    return { playerLeft: () => note('left'), erase: () => note('erased') };
  }
  protected override signNotice() {
    return Promise.resolve('');
  }
}

/** Sam and Maya's team, each with their seat number as the hash of their token. */
async function plainTeam(rooms: number) {
  const now = Date.now();
  const secret = 'invite';
  const solo = createPair({
    id: 'team',
    name: 'Sam',
    timeZone: 'UTC',
    tokenHash: '1',
    inviteSecret: secret,
    now,
  });
  const pair = claimSeat(solo, { secret, name: 'Maya', tokenHash: '2', now })?.team ?? solo;
  const state = fakeState();
  const team = new PlainTeam(state.ctx, { rooms });
  expect(await team.create(pair)).toBe(true);
  return { team, pair, ...state };
}

test('a team is started once, and opens only for its seats', async () => {
  const { team, pair } = await plainTeam(1);
  expect(await team.create({ ...pair, timeZone: 'Asia/Tokyo' })).toBe(false);
  expect(await team.forSeat(1, '1')).toEqual(pair);
  expect(await team.forSeat(1, '2')).toBeNull();
});

test('a player who leaves is taken out of every room, and the last one deletes it all', async () => {
  const { team, data } = await plainTeam(60);
  await team.left(2, '2');
  await team.alarm();
  expect(team.tidied).toHaveLength(50);
  await team.alarm();
  expect(new Set(team.tidied).size).toBe(60);
  expect(team.tidied[0]).toBe('left room-0');
  expect(await team.forSeat(1, '1')).toMatchObject({ seats: { 2: null } });

  team.tidied = [];
  await team.left(1, '1');
  await team.alarm();
  await team.alarm();
  expect(team.tidied).toHaveLength(60);
  expect(team.tidied[0]).toBe('erased room-0');
  expect(data.size).toBe(0);
});

test('a team tries again later if a room can’t be reached', async () => {
  const logged = vi.spyOn(console, 'error').mockReturnValue();
  const { team, data, alarm } = await plainTeam(1);
  await team.left(2, '2');
  team.failing = true;
  await team.alarm();
  expect(alarm()).toBeGreaterThan(Date.now() + DAY / 48);
  expect(data.has('tidying')).toBe(true);
  expect(logged).toHaveBeenCalledOnce();
  team.failing = false;
  await team.alarm();
  expect(data.has('tidying')).toBe(false);
  logged.mockRestore();
});

test('a team nobody opens for 400 days is deleted', async () => {
  vi.useFakeTimers();
  const { team, data } = await plainTeam(1);
  vi.setSystemTime(Date.now() + 399 * DAY);
  await team.alarm();
  expect(data.has('team')).toBe(true);
  vi.setSystemTime(Date.now() + 2 * DAY);
  await team.alarm();
  await team.alarm();
  expect(data.size).toBe(0);
});
