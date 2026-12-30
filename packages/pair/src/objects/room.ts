/**
 * A live game room for a pair: storage and sockets here, every rule in the
 * game that extends it. Each phone holds a WebSocket to the room, and is sent
 * its own view of the game whenever anything changes. The room knows nothing
 * of turns, so a game can take them or have both players move at once.
 *
 * It uses WebSocket hibernation, so a game nobody is playing costs nothing
 * while the sockets stay open.
 */

import { DurableObject } from 'cloudflare:workers';
import type { LookingMessage, RoomMessage, TeamView } from '../room.ts';
import type { Seat } from '../seat.ts';
import { requestKey } from '../server/limits.ts';

/** What the Worker tells a room about the phone it's connecting. A game adds what it needs to begin. */
export interface PairArrival {
  seat: Seat;
  names: TeamView['names'];
}

/** Request headers the Worker sets when it hands a room a WebSocket. Never from a phone. */
const ARRIVAL_HEADER = 'x-two-down-arrival';

/** The request a Worker hands a room, to connect the phone that sent `request`. */
export function pairArrival(request: Request, arrival: PairArrival): Request {
  const headers = new Headers(request.headers);
  headers.set(ARRIVAL_HEADER, JSON.stringify(arrival));
  return new Request(request.url, { method: 'GET', headers });
}

interface Attachment {
  seat: Seat;
  /** Whose rate limit this phone's messages count against. */
  address: string;
  /** The page is hidden: the phone is locked, or it's in another app or tab. */
  away?: boolean;
}

const attachment = (ws: WebSocket) => ws.deserializeAttachment() as Attachment;

/** Far more tabs than anyone has open; past this, a seat's new sockets are refused. */
const MAX_SOCKETS_PER_SEAT = 8;

/**
 * `Game` is the record a room stores. `Message` is everything a phone may
 * send, and `Reply` everything it may be sent.
 */
export abstract class PairRoom<
  Env,
  Game,
  Arrival extends PairArrival,
  Message extends { type: string },
  Reply extends { type: string },
> extends DurableObject<Env> {
  /** The game, or null until someone opens it. Change it with `save`. */
  protected game: Game | null = null;
  protected names: TeamView['names'] = { 1: null, 2: null };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Waking from hibernation rebuilds this object; read the game back before any message.
    void ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<Game>('room');
      this.game = stored === undefined ? null : this.wake(stored);
      this.names = (await ctx.storage.get<TeamView['names']>('names')) ?? this.names;
    });
  }

  /**
   * The game as it was stored, on its way back into memory. A game whose rules
   * change between deploys can bring it up to date here, or give null to begin again.
   */
  protected wake(stored: Game): Game | null {
    return stored;
  }

  /**
   * A new game for the phone that just arrived, or null if there's none to
   * play. With only one player on the team that can also mean not yet: their
   * phone is kept waiting, and the game begins once a partner has joined.
   */
  protected abstract begin(arrival: Arrival): Game | null;

  /** Reads a message from a phone, or null if it isn't one. */
  protected abstract read(data: string): Message | LookingMessage | null;

  /**
   * Acts on a message from `seat`, once both players are on the team: `save`
   * and `broadcast` a change, or `send` the phone the reason there wasn't one.
   */
  protected abstract play(game: Game, seat: Seat, message: Message, ws: WebSocket): Promise<void>;

  /** What `seat`'s phone is sent: its own view of the game, and the team. */
  protected abstract viewMessage(game: Game, seat: Seat, team: TeamView): Reply;

  /** Counts a message against its sender's address. False once they've sent too many. */
  protected abstract mayMessage(address: string, message: Message | null): Promise<boolean>;

  /**
   * Whether a message only matters in the moment, like a letter being typed.
   * If it can't be acted on it's dropped, and the phone isn't told.
   */
  protected abstract passing(message: Message): boolean;

  override async fetch(request: Request): Promise<Response> {
    const raw = request.headers.get(ARRIVAL_HEADER);
    if (!raw || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket from the Worker', { status: 400 });
    }
    const arrival = JSON.parse(raw) as Arrival;
    if (this.socketsOf(arrival.seat).length >= MAX_SOCKETS_PER_SEAT) {
      return new Response('Open in too many places', { status: 429 });
    }

    if (!this.game) {
      const game = this.begin(arrival);
      const { names } = arrival;
      if (game) await this.save(game);
      else if (names[1] !== null && names[2] !== null) {
        return new Response('No game to play', { status: 404 });
      }
    }
    await this.setNames(arrival.names);

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      seat: arrival.seat,
      address: requestKey(request),
    } satisfies Attachment);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Starts the room with a game that's already under way, unless it has one. */
  async open(game: Game, names: TeamView['names']): Promise<void> {
    if (this.game) return;
    await this.save(game);
    await this.setNames(names);
  }

  /** Puts a new game in place of the one here, and shows it to every open phone. */
  async replace(game: Game, names: TeamView['names']): Promise<void> {
    await this.save(game);
    await this.setNames(names);
    this.broadcast();
  }

  /** Whether this room's game has begun, so a phone may come back to it. */
  started(): boolean {
    return this.game !== null;
  }

  /** Called by the Worker when a partner joins or moves phones, so names stay current. */
  async refresh(names: TeamView['names']): Promise<void> {
    await this.setNames(names);
    this.broadcast();
  }

  /** Forgets a player who left the team, and closes any phone still open in their seat. */
  async playerLeft(names: TeamView['names']): Promise<void> {
    // A team may never have used this room. Don't store anything if so.
    if (!this.game && this.names[1] === null && this.names[2] === null) return;
    await this.setNames(names);
    for (const seat of [1, 2] as const) if (names[seat] === null) this.close(seat);
    this.broadcast();
  }

  /** Deletes the game, once nobody is left on the team. */
  async erase(): Promise<void> {
    this.close(1);
    this.close(2);
    this.game = null;
    this.names = { 1: null, 2: null };
    await this.ctx.storage.deleteAll();
  }

  /** Closes `seat`'s sockets, once a new phone has taken the seat. */
  signOut(seat: Seat): void {
    for (const ws of this.socketsOf(seat)) {
      this.send(ws, { type: 'seat-moved' });
      ws.close(1000, 'Seat moved to another phone');
    }
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const { seat, address } = attachment(ws);
    const message = typeof data === 'string' ? this.read(data) : null;
    const looks = message && isLooking(message);
    const passing = message !== null && !looks && this.passing(message);
    if (!(await this.mayMessage(address, looks ? null : message))) {
      if (!passing) this.send(ws, { type: 'refused', reason: 'too-fast' });
      return;
    }
    if (message && isLooking(message)) {
      const seen = attachment(ws);
      if ((seen.away ?? false) === !message.here) return;
      ws.serializeAttachment({ ...seen, away: !message.here } satisfies Attachment);
      this.broadcast();
      return;
    }
    // Read after the wait above, so a move that landed meanwhile is seen.
    const { game } = this;
    if (!game || !message) {
      this.send(ws, { type: 'refused', reason: 'bad-message' });
      return;
    }
    if (this.names[1] === null || this.names[2] === null) {
      if (!passing) this.send(ws, { type: 'refused', reason: 'waiting-for-partner' });
      return;
    }
    await this.play(game, seat, message, ws);
  }

  override webSocketClose(ws: WebSocket, code: number): void {
    try {
      ws.close(code === 1005 ? 1000 : code);
    } catch {
      // Already closed.
    }
    this.broadcast(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.broadcast(ws);
  }

  /** Stores the game as it now stands. */
  protected async save(game: Game): Promise<void> {
    this.game = game;
    await this.ctx.storage.put('room', game);
  }

  /** Whether `seat` has the game in front of them right now. */
  protected looking(seat: Seat): boolean {
    return this.socketsOf(seat).some((ws) => !attachment(ws).away);
  }

  /** Sends every open phone its own view. `leaving` is a socket that's closing. */
  protected broadcast(leaving?: WebSocket): void {
    const { game } = this;
    if (!game) return;
    const sockets = this.ctx
      .getWebSockets()
      .filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN);
    const online = { 1: false, 2: false };
    for (const ws of sockets) {
      const { seat, away } = attachment(ws);
      if (!away) online[seat] = true;
    }
    const team: TeamView = { names: this.names, online };
    for (const ws of sockets) this.send(ws, this.viewMessage(game, attachment(ws).seat, team));
  }

  /** Sends something to every phone open in `seat`. */
  protected sendTo(seat: Seat, message: Reply): void {
    for (const ws of this.socketsOf(seat)) this.send(ws, message);
  }

  protected send(ws: WebSocket, message: Reply | RoomMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The phone went away mid-send; it gets a full view when it reconnects.
    }
  }

  private close(seat: Seat): void {
    for (const ws of this.socketsOf(seat)) ws.close(1000, 'Left the team');
  }

  private socketsOf(seat: Seat): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN && attachment(ws).seat === seat);
  }

  protected async setNames(names: TeamView['names']): Promise<void> {
    if (names[1] === this.names[1] && names[2] === this.names[2]) return;
    this.names = names;
    await this.ctx.storage.put('names', names);
  }
}

const isLooking = (message: { type: string }): message is LookingMessage =>
  message.type === 'looking';
