/**
 * The two Durable Objects. Each is a thin shell: storage and sockets here,
 * every rule in `teams.ts` and `referee.ts`, which are tested on their own.
 *
 * - `Team`, one per team: the seats, the time zone and the open join link.
 * - `GameRoom`, one per team per day: the game, refereed. Both phones hold a
 *   WebSocket to it. It uses WebSocket hibernation, so a game nobody is
 *   playing costs nothing while the sockets stay open.
 */

import { DurableObject } from 'cloudflare:workers';
import {
  MAX_MESSAGE_BYTES,
  parseClientMessage,
  type IsoDate,
  type Seat,
  type ServerMessage,
  type TeamView,
} from '@two-down/game';
import { lexicon, puzzleOn } from './api.ts';
import { judge, newRoom, viewMessage, type RoomRecord } from './referee.ts';
import {
  claimSeat,
  createTeam,
  holdsSeat,
  inviteForPartner,
  openInvite,
  type TeamRecord,
} from './teams.ts';

export interface Env {
  TEAMS: DurableObjectNamespace<Team>;
  ROOMS: DurableObjectNamespace<GameRoom>;
}

export class Team extends DurableObject<Env> {
  private async load(): Promise<TeamRecord | null> {
    return (await this.ctx.storage.get<TeamRecord>('team')) ?? null;
  }

  private async save(team: TeamRecord): Promise<void> {
    await this.ctx.storage.put('team', team);
  }

  /** Starts the team. False if this id is already taken. */
  async create(options: Parameters<typeof createTeam>[0]): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(createTeam(options));
    return true;
  }

  /** The team, if `tokenHash` holds `seat` on it. */
  async forSeat(seat: Seat, tokenHash: string): Promise<TeamRecord | null> {
    const team = await this.load();
    return team && holdsSeat(team, seat, tokenHash) ? team : null;
  }

  /** The team and the invited seat, if `secret` opens it. Changes nothing. */
  async peek(secret: string, now: number): Promise<{ team: TeamRecord; seat: Seat } | null> {
    const team = await this.load();
    const invite = team && openInvite(team, secret, now);
    return team && invite ? { team, seat: invite.seat } : null;
  }

  async claim(
    options: Parameters<typeof claimSeat>[1],
  ): Promise<{ team: TeamRecord; seat: Seat } | null> {
    const team = await this.load();
    const claimed = team && claimSeat(team, options);
    if (!claimed) return null;
    await this.save(claimed.team);
    return claimed;
  }

  /** A fresh join link for the partner of `seat`, if `tokenHash` holds it. */
  async invite(
    seat: Seat,
    tokenHash: string,
    secret: string,
    now: number,
  ): Promise<TeamRecord | null> {
    const team = await this.forSeat(seat, tokenHash);
    if (!team) return null;
    const next = inviteForPartner(team, seat, secret, now);
    await this.save(next);
    return next;
  }
}

/** What the Worker tells a room about the phone it's connecting. */
export interface Arrival {
  teamId: string;
  date: IsoDate;
  seat: Seat;
  names: TeamView['names'];
}

/** Request headers the Worker sets when it hands a room a WebSocket. Never from a phone. */
const ARRIVAL_HEADER = 'x-two-down-arrival';

export function arrivalRequest(request: Request, arrival: Arrival): Request {
  const headers = new Headers(request.headers);
  headers.set(ARRIVAL_HEADER, JSON.stringify(arrival));
  return new Request(request.url, { method: 'GET', headers });
}

interface Attachment {
  seat: Seat;
}

export class GameRoom extends DurableObject<Env> {
  private room: RoomRecord | null = null;
  private names: TeamView['names'] = { 1: null, 2: null };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Waking from hibernation rebuilds this object; read the game back before any message.
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomRecord>('room')) ?? null;
      this.names = (await ctx.storage.get<TeamView['names']>('names')) ?? this.names;
    });
  }

  override async fetch(request: Request): Promise<Response> {
    const raw = request.headers.get(ARRIVAL_HEADER);
    if (!raw || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket from the Worker', { status: 400 });
    }
    const arrival = JSON.parse(raw) as Arrival;

    if (!this.room) {
      const puzzle = puzzleOn(arrival.date);
      if (!puzzle) return new Response('No puzzle today', { status: 404 });
      this.room = newRoom(arrival.teamId, arrival.date, puzzle);
      await this.ctx.storage.put('room', this.room);
    }
    await this.setNames(arrival.names);

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ seat: arrival.seat } satisfies Attachment);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Called by the Worker when a partner joins or moves phones, so names stay current. */
  async refresh(names: TeamView['names']): Promise<void> {
    await this.setNames(names);
    this.broadcast();
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const { seat } = ws.deserializeAttachment() as Attachment;
    const room = this.room;
    const message =
      typeof data === 'string' && data.length <= MAX_MESSAGE_BYTES
        ? parseClientMessage(data)
        : null;
    if (!room || !message) {
      send(ws, { type: 'refused', reason: 'bad-message' });
      return;
    }

    if (this.names[1] === null || this.names[2] === null) {
      send(ws, { type: 'refused', reason: 'waiting-for-partner' });
      return;
    }
    const outcome = judge(room, seat, message, lexicon);
    if (outcome.kind === 'refused') {
      send(ws, outcome.reply);
      return;
    }
    this.room = outcome.room;
    await this.ctx.storage.put('room', outcome.room);
    this.broadcast();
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

  private async setNames(names: TeamView['names']): Promise<void> {
    if (names[1] === this.names[1] && names[2] === this.names[2]) return;
    this.names = names;
    await this.ctx.storage.put('names', names);
  }

  /** Sends every open phone its own view. `leaving` is a socket that's closing. */
  private broadcast(leaving?: WebSocket): void {
    const room = this.room;
    if (!room) return;
    const sockets = this.ctx
      .getWebSockets()
      .filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN);
    const seatOf = (ws: WebSocket) => (ws.deserializeAttachment() as Attachment).seat;
    const online = { 1: false, 2: false };
    for (const ws of sockets) online[seatOf(ws)] = true;
    const team: TeamView = { names: this.names, online };
    for (const ws of sockets) send(ws, viewMessage(room, seatOf(ws), team));
  }
}

function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // The phone went away mid-send; it gets a full view when it reconnects.
  }
}
