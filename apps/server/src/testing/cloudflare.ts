/**
 * Just enough of Cloudflare to run the real Worker and its Durable Objects in
 * a unit test: storage, calls between objects, and WebSockets.
 *
 * Calls are delivered one at a time, in whatever order `random` says, so a
 * test can try the ways that requests from several phones can cross. As on
 * Cloudflare, nothing new reaches an object while it's waiting for its own
 * storage, but anything can while it's waiting for another object.
 */

import { DatabaseSync } from 'node:sqlite';

type Listener = (message: unknown) => void;

/** One end of a WebSocket. */
export class FakeSocket {
  static readonly OPEN = 1;
  readyState = 1;
  /** Everything sent to this end, oldest first. */
  readonly inbox: unknown[] = [];
  onMessage: Listener | null = null;
  private attached: unknown;
  other!: FakeSocket;

  send(data: string): void {
    if (this.other.readyState !== 1) throw new Error('Closed');
    const message: unknown = JSON.parse(data);
    this.other.inbox.push(message);
    this.other.onMessage?.(message);
  }
  close(): void {
    this.readyState = 3;
    this.other.readyState = 3;
  }
  serializeAttachment(value: unknown): void {
    this.attached = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attached);
  }
}

export class FakeSocketPair {
  readonly 0 = new FakeSocket();
  readonly 1 = new FakeSocket();
  constructor() {
    this[0].other = this[1];
    this[1].other = this[0];
  }
}

/** Node's own refuses 101, the answer that opens a WebSocket. */
export class FakeResponse extends Response {
  override readonly webSocket: never;
  constructor(body?: BodyInit | null, init: ResponseInit & { webSocket?: unknown } = {}) {
    super(body, { ...init, status: init.status === 101 ? 200 : (init.status ?? 200) });
    this.webSocket = (init.webSocket ?? null) as never;
    if (init.status === 101) Object.defineProperty(this, 'status', { value: 101 });
  }
}

/** Storage that answers in the same turn of the event loop, so nothing is delivered meanwhile. */
class FakeStorage {
  readonly data = new Map<string, unknown>();
  private alarmAt: number | null = null;
  private database: DatabaseSync | undefined;

  readonly sql = {
    exec: (query: string, ...values: unknown[]) => {
      this.database ??= new DatabaseSync(':memory:');
      // Several statements at once, as when making tables, take no values.
      if (query.includes(';')) {
        this.database.exec(query);
        return { toArray: () => [] };
      }
      const rows = this.database.prepare(query).all(...values);
      return { toArray: () => rows.map((row) => ({ ...row })) };
    },
  };

  get(key: string): Promise<unknown> {
    return Promise.resolve(structuredClone(this.data.get(key)));
  }
  put(key: string | Record<string, unknown>, value?: unknown): Promise<void> {
    const entries = typeof key === 'string' ? [[key, value] as const] : Object.entries(key);
    for (const [k, v] of entries) this.data.set(k, structuredClone(v));
    return Promise.resolve();
  }
  delete(key: string | string[]): Promise<boolean | number> {
    if (typeof key === 'string') return Promise.resolve(this.data.delete(key));
    return Promise.resolve(key.filter((k) => this.data.delete(k)).length);
  }
  list({ prefix = '', limit = Infinity }: { prefix?: string; limit?: number } = {}): Promise<
    Map<string, unknown>
  > {
    const found = [...this.data].filter(([k]) => k.startsWith(prefix)).sort(byKey);
    return Promise.resolve(new Map(structuredClone(found.slice(0, limit))));
  }
  deleteAll(): Promise<void> {
    this.data.clear();
    this.alarmAt = null;
    return Promise.resolve();
  }
  setAlarm(at: number): Promise<void> {
    this.alarmAt = at;
    return Promise.resolve();
  }
  getAlarm(): Promise<number | null> {
    return Promise.resolve(this.alarmAt);
  }
}

const byKey = ([a]: [string, unknown], [b]: [string, unknown]) => (a < b ? -1 : a > b ? 1 : 0);

/** Holds up what's on its way between objects, and lets it through one at a time. */
class Deliveries {
  private readonly waiting: (() => void)[] = [];
  private running = false;
  constructor(private readonly random: () => number) {}

  add(deliver: () => void): void {
    this.waiting.push(deliver);
    if (!this.running) this.next();
  }
  private next(): void {
    this.running = this.waiting.length > 0;
    if (!this.running) return;
    // After everything the last one set off that needs no delivery of its own.
    setImmediate(() => {
      const at = Math.floor(this.random() * this.waiting.length);
      this.waiting.splice(at, 1)[0]?.();
      this.next();
    });
  }
}

interface Live {
  object: Record<string, (...args: unknown[]) => unknown>;
  storage: FakeStorage;
  gate: { open: Promise<unknown> };
}

type ObjectClass = new (ctx: DurableObjectState, env: never) => object;

export interface Namespace {
  getByName(name: string): unknown;
  /** What an object has stored, for a test to look at. */
  stored(name: string, key: string): unknown;
}

/** Makes namespaces whose objects talk to each other through `random`'s order. */
export function fakeObjects(random: () => number) {
  const deliveries = new Deliveries(random);
  const arrive = () =>
    new Promise<void>((resolve) => {
      deliveries.add(resolve);
    });

  return function namespace(Class: ObjectClass, env: object): Namespace {
    const objects = new Map<string, Live>();

    const start = (name: string): Live => {
      const storage = new FakeStorage();
      const gate = { open: Promise.resolve() as Promise<unknown> };
      const sockets: FakeSocket[] = [];
      const ctx = {
        id: { name },
        storage,
        acceptWebSocket: (ws: FakeSocket) => sockets.push(ws),
        getWebSockets: () => sockets.filter((ws) => ws.readyState === 1),
        waitUntil: () => undefined,
        blockConcurrencyWhile: <T>(run: () => Promise<T>): Promise<T> => {
          const done = run();
          gate.open = gate.open.then(() => done).catch(() => undefined);
          return done;
        },
      };
      const object = new Class(ctx as unknown as DurableObjectState, env as never);
      const live = { object: object as Live['object'], storage, gate };
      objects.set(name, live);
      return live;
    };

    const call = async (name: string, method: string, args: unknown[]): Promise<unknown> => {
      const sent = method === 'fetch' ? args : structuredClone(args);
      await arrive();
      const { object, gate } = objects.get(name) ?? start(name);
      await gate.open;
      try {
        const result = await object[method]?.(...sent);
        if (result instanceof FakeResponse) {
          const phone = result.webSocket as FakeSocket | null;
          if (phone) listen(phone, object, gate);
          return result;
        }
        return structuredClone(result);
      } finally {
        await arrive();
      }
    };

    /** What the phone sends goes to the object as any other call does. */
    const listen = (phone: FakeSocket, object: Live['object'], gate: Live['gate']) => {
      const server = phone.other;
      phone.send = (data: string) => {
        void arrive()
          .then(() => gate.open)
          .then(() => object.webSocketMessage?.(server, data));
      };
      phone.close = () => {
        phone.readyState = 3;
        void arrive().then(() => object.webSocketClose?.(server, 1000));
      };
    };

    return {
      getByName: (name) =>
        new Proxy(
          {},
          {
            get: (_, method) =>
              typeof method === 'string' && method !== 'then'
                ? (...args: unknown[]) => call(name, method, args)
                : undefined,
          },
        ),
      stored: (name, key) => objects.get(name)?.storage.data.get(key),
    };
  };
}
