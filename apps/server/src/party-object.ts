/**
 * One hint party, held live (rules in `@two-down/game/party`). Every phone has
 * a WebSocket to it and is sent its own view whenever anything changes, so no
 * phone is sent a word its player shouldn't see. It plays the robots' moves
 * too, and deletes itself a day after the last one.
 */

import { DurableObject } from 'cloudflare:workers';
import {
  addPlayer,
  guessWord,
  hurry,
  newParty,
  nextRound,
  parsePartyMessage,
  partyView,
  passHint,
  removePlayer,
  robotGuess,
  robotHint,
  sendHint,
  startGame,
  type PartyGame,
  type PartyMessage,
  type PartyReply,
  type PartyResult,
} from '@two-down/game/party';
import { requestKey, sameString, spend } from '@two-down/pair/server';
import partyWords from '../../../data/party.json';
import { lexicon } from './api.ts';
import type { Env } from './objects.ts';

/** How long a party is kept after its last move. */
export const PARTY_TTL_MS = 24 * 60 * 60 * 1000;
/** How long a robot looks at a hint before it guesses, so everyone can follow along. */
const ROBOT_THINKS_MS = 3500;
/** Far more tabs than anyone has open. */
const MAX_SOCKETS_PER_PLAYER = 4;

interface PartyRecord {
  game: PartyGame;
  /** Each person's token, hashed, by player id. */
  tokens: Record<number, string>;
  /** Words already played here, by index, so none comes up twice. */
  used: number[];
}

interface Attachment {
  id: number;
  /** Whose rate limit this phone's messages count against. */
  address: string;
}

const PLAYER_HEADER = 'x-two-down-party-player';

/** The request a Worker hands a party, to connect `id`'s phone. */
export function partyArrival(request: Request, id: number): Request {
  const headers = new Headers(request.headers);
  headers.set(PLAYER_HEADER, String(id));
  return new Request(request.url, { method: 'GET', headers });
}

const attachment = (ws: WebSocket) => ws.deserializeAttachment() as Attachment;
const robotWords = () => partyWords.robots.split(' ');

export class Party extends DurableObject<Env> {
  private record: PartyRecord | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Waking from hibernation rebuilds this object; read the party back first.
    void ctx.blockConcurrencyWhile(async () => {
      this.record = (await ctx.storage.get<PartyRecord>('party')) ?? null;
    });
  }

  /** Opens a new party under this code. False if one is already going. */
  async create(): Promise<boolean> {
    if (this.record) return false;
    await this.save({ game: newParty(), tokens: {}, used: [] });
    return true;
  }

  /** Who's here, for someone about to join, and which player `claim` is. Null if there's no party. */
  look(
    claim: { id: number; tokenHash: string } | null,
  ): { names: string[]; you: number | null } | null {
    if (!this.record) return null;
    return {
      names: this.record.game.players.map((p) => p.name),
      you: claim && this.holds(claim.id, claim.tokenHash) ? claim.id : null,
    };
  }

  /** Adds a person. Returns their player id, or why not. */
  async join(name: string, tokenHash: string): Promise<number | 'full' | 'gone'> {
    const { record } = this;
    if (!record) return 'gone';
    const added = addPlayer(record.game, name);
    const id = added.ok ? added.game.players.at(-1)?.id : undefined;
    if (!added.ok || id === undefined) return 'full';
    await this.save({ ...record, game: added.game, tokens: { ...record.tokens, [id]: tokenHash } });
    this.broadcast();
    return id;
  }

  /** Forgets a person. The last one out deletes the party. */
  async leave(id: number, tokenHash: string): Promise<void> {
    const { record } = this;
    if (!record || !this.holds(id, tokenHash)) return;
    for (const ws of this.socketsOf(id)) ws.close(1000, 'Left the party');
    const tokens = Object.fromEntries(
      Object.entries(record.tokens).filter(([other]) => Number(other) !== id),
    );
    if (Object.keys(tokens).length === 0) {
      await this.erase();
      return;
    }
    await this.save({ ...record, tokens, game: removePlayer(record.game, id) });
    this.broadcast();
  }

  override fetch(request: Request): Response {
    const id = Number(request.headers.get(PLAYER_HEADER));
    if (!this.record || !(id in this.record.tokens)) {
      return new Response('No such party', { status: 404 });
    }
    if (this.socketsOf(id).length >= MAX_SOCKETS_PER_PLAYER) {
      return new Response('Open in too many places', { status: 429 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, address: requestKey(request) } satisfies Attachment);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const { id, address } = attachment(ws);
    if (!(await spend(this.env, address))) {
      this.send(ws, { type: 'refused', reason: 'too-fast' });
      return;
    }
    const message = typeof data === 'string' ? parsePartyMessage(data) : null;
    // Read after the wait above, so a move that landed meanwhile is seen.
    const { record } = this;
    if (!record || !message) {
      this.send(ws, { type: 'refused', reason: 'bad-message' });
      return;
    }
    const result = this.play(record, id, message);
    if (!result.ok) {
      const { error, detail } = result;
      this.send(ws, { type: 'refused', reason: error, ...(detail !== undefined && { detail }) });
      return;
    }
    await this.settle(result.game);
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

  /** A robot's turn to guess, or time to delete a party nobody is playing. */
  override async alarm(): Promise<void> {
    const { record } = this;
    if (!record) return;
    const robot = robotGuessing(record.game);
    if (robot === null || !record.game.round) {
      await this.erase();
      return;
    }
    const word = robotGuess(record.game.round, robotWords(), Math.random);
    const guessed = word === null ? null : guessWord(record.game, robot, word, lexicon);
    const result = guessed?.ok ? guessed : passHint(record.game, robot);
    if (result.ok) await this.settle(result.game);
  }

  private play(record: PartyRecord, id: number, message: PartyMessage): PartyResult {
    const { game } = record;
    switch (message.type) {
      case 'start':
        return startGame(game, this.here(), this.takeWord(record));
      case 'next':
        return nextRound(game, this.here(), this.takeWord(record));
      case 'hint':
        return sendHint(game, id, message.word, lexicon);
      case 'guess':
        return guessWord(game, id, message.word, lexicon);
      case 'pass':
        return passHint(game, id);
      case 'hurry':
        return hurry(game, id, this.here());
      case 'add-robot':
        return canChangeRobots(game) ? addPlayer(game, null) : { ok: false, error: 'not-now' };
      case 'remove-robot':
        return canChangeRobots(game) && game.players.some((p) => p.id === message.id && p.robot)
          ? { ok: true, game: removePlayer(game, message.id) }
          : { ok: false, error: 'not-now' };
    }
  }

  /** A word this party hasn't played. It only counts as used once its round starts. */
  private takeWord({ used }: PartyRecord): { word: string; decoys: string } {
    const { secrets } = partyWords;
    const all = secrets.map((_, i) => i);
    const fresh = all.filter((i) => !used.includes(i));
    const from = fresh.length > 0 ? fresh : all;
    const secret = secrets[from[Math.floor(Math.random() * from.length)] ?? 0];
    if (!secret) throw new Error('No party words');
    return secret;
  }

  /** Stores the game after a move, with any hints the robots owe, and shows everyone. */
  private async settle(moved: PartyGame): Promise<void> {
    const { record } = this;
    if (!record) return;
    let game = moved;
    let { used } = record;
    const secret = game.round?.secret.word;
    const index = partyWords.secrets.findIndex((s) => s.word === secret);
    if (index >= 0 && !used.includes(index)) used = [...used, index];
    for (const { id, robot } of game.players) {
      const { round } = game;
      if (game.phase !== 'hint' || !round || !robot) continue;
      if (!round.hinters.includes(id) || round.sent.some((h) => h.by === id)) continue;
      const word = robotHint(round.secret, robotWords(), Math.random);
      const sent = word === null ? null : sendHint(game, id, word, lexicon);
      if (sent?.ok) game = sent.game;
    }
    await this.save({ ...record, game, used });
    this.broadcast();
  }

  private async save(record: PartyRecord): Promise<void> {
    this.record = record;
    await this.ctx.storage.put('party', record);
    const wait = robotGuessing(record.game) === null ? PARTY_TTL_MS : ROBOT_THINKS_MS;
    await this.ctx.storage.setAlarm(Date.now() + wait);
  }

  private async erase(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'The party is over');
    this.record = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private holds(id: number, tokenHash: string): boolean {
    const known = this.record?.tokens[id];
    return known !== undefined && sameString(known, tokenHash);
  }

  /** Everyone who can play right now: the robots, and people whose phones are connected. */
  private here(leaving?: WebSocket): Set<number> {
    const robots = this.record?.game.players.filter((p) => p.robot).map((p) => p.id) ?? [];
    return new Set([...robots, ...this.open(leaving).map((ws) => attachment(ws).id)]);
  }

  private open(leaving?: WebSocket): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN);
  }

  private socketsOf(id: number): WebSocket[] {
    return this.open().filter((ws) => attachment(ws).id === id);
  }

  private broadcast(leaving?: WebSocket): void {
    const { record } = this;
    if (!record) return;
    const here = this.here(leaving);
    for (const ws of this.open(leaving)) {
      this.send(ws, { type: 'view', view: partyView(record.game, attachment(ws).id, here) });
    }
  }

  private send(ws: WebSocket, message: PartyReply): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The phone went away mid-send; it gets a full view when it reconnects.
    }
  }
}

/** Robots come and go between games, never during one. */
const canChangeRobots = (game: PartyGame) => game.phase === 'lobby' || game.phase === 'over';

/** The robot whose guess everyone is waiting on, if it's one's turn. */
function robotGuessing({ phase, round, players }: PartyGame): number | null {
  if (phase !== 'guess' || !round) return null;
  return players.find((p) => p.id === round.guesser && p.robot)?.id ?? null;
}
