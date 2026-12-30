/**
 * People with phones, for tests of who plays what with whom. Each phone talks
 * to the real Worker as the app does, and every puzzle it's shown is written
 * down. Showing anyone one puzzle in two different games is the mistake these
 * tests are here to catch, so that throws straight away.
 */

import {
  currentSeat,
  moveNumber,
  partnerOf,
  type IsoDate,
  type Move,
  type PastGames,
  type PlayerView,
  type Seat,
  type SentGames,
  type ServerMessage,
  type SoloWord,
  type TeamInfo,
  type TeamStats,
} from '@two-down/game';
import { EXTRA_COUNT, puzzleFrom, puzzleOn } from '../api.ts';
import { handleBotGame } from '../bot-games.ts';
import { handleDownToOne } from '../down-to-one.ts';
import { handleLab, LabRoom } from '../lab.ts';
import { handleLive } from '../live.ts';
import { metricsReport, type MetricsReport } from '../metrics.ts';
import { GameRoom, JoinCodes, Metrics, Team, type Env } from '../objects.ts';
import { handleOnePhone, handleOpening } from '../opening.ts';
import { Player } from '../player.ts';
import { extraRoomName, roomName } from '../referee.ts';
import { handleVisit } from '../visits-live.ts';
import { extraKey, type TeamRecord } from '../teams.ts';
import { dayKey, ownKey, type PuzzleKey } from '../words.ts';
import { fakeObjects, FakeSocket, type Namespace } from './cloudflare.ts';

const ORIGIN = 'https://two-down.test';

/** Real words that every made-up hand can spell (see puzzles.ts). */
const HINTS = ['seat', 'east', 'teas', 'eats', 'sate', 'tea', 'eat', 'set', 'sea', 'sat', 'ate'];

export interface Peeked {
  status: number;
  from?: string | null;
  name?: string | null;
  own?: true;
  joined?: string;
  taken?: true;
  hint?: { word: string };
}

export interface Today {
  date: IsoDate;
  daily: boolean;
  view: PlayerView | null;
  yesterday: { date: IsoDate; view: PlayerView; extra?: number } | null;
  extra: PlayerView | null;
}

/** A repeatable stand-in for chance. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  readonly env: Env;
  private readonly namespaces: Record<'TEAMS' | 'ROOMS' | 'PLAYERS' | 'LAB', Namespace>;
  private readonly keys = new Map<string, PuzzleKey>();
  /** Once someone has had every puzzle, repeats are all that's left. */
  mayRepeat = false;

  constructor(random: () => number = () => 0) {
    const env = { RATE_LIMITS: 'off' } as Record<string, unknown>;
    const namespace = fakeObjects(random);
    this.namespaces = {
      TEAMS: namespace(Team, env),
      ROOMS: namespace(GameRoom, env),
      PLAYERS: namespace(Player, env),
      LAB: namespace(LabRoom, env),
    };
    Object.assign(env, this.namespaces, {
      CODES: namespace(JoinCodes, env),
      METRICS: namespace(Metrics, env),
    });
    this.env = env as unknown as Env;
    const note = (key: PuzzleKey) => {
      for (const { word } of puzzleFrom(key)?.words ?? []) this.keys.set(word, key);
    };
    for (let i = 0; i < EXTRA_COUNT; i++) note(ownKey(i));
  }

  /** Everything the metrics page is made from. */
  rows() {
    return this.env.METRICS.getByName('all').rows();
  }

  /** The metrics page's numbers, as read on `today`. */
  async metrics(today: IsoDate): Promise<MetricsReport> {
    const { pairs, games, extras, solo, landed, visitors, bot } = await this.rows();
    return metricsReport(pairs, games, today, extras, solo, landed, visitors, bot);
  }

  person(name: string): Person {
    return new Person(this, name);
  }

  team(id: string): TeamRecord {
    const team = this.namespaces.TEAMS.stored(id, 'team');
    if (!team) throw new Error('No such team');
    return team as TeamRecord;
  }

  /** What one of the server's objects has in storage. */
  stored(where: keyof World['namespaces'], name: string, key: string): unknown {
    return this.namespaces[where].stored(name, key);
  }

  /** Which puzzle a view is of. */
  puzzleOf(view: PlayerView, date: IsoDate): PuzzleKey {
    const word = view.words[partnerOf(view.seat)] ?? '';
    const own = this.keys.get(word);
    if (own) return own;
    // The sample schedule goes round, so only a date says which day's it is.
    for (const near of [0, -1, 1, -2]) {
      const day = shift(date, near);
      if (puzzleOn(day)?.words.some((w) => w.word === word)) return dayKey(day);
    }
    throw new Error('Not a puzzle');
  }

  /** The word `view`'s player is looking for. */
  answerTo(view: PlayerView, date: IsoDate): string {
    // Not by seat: two games can have the same words the other way round.
    const theirs = view.words[partnerOf(view.seat)];
    const words = puzzleFrom(this.puzzleOf(view, date))?.words;
    return words?.find((w) => w.word !== theirs)?.word ?? '';
  }

  /** What a game is called however often it has moved between teams. */
  gameId(teamId: string, extra: number | undefined, date: IsoDate): string {
    if (extra === undefined) return roomName(teamId, date);
    return this.team(teamId).extras?.[extra - 1]?.from ?? extraRoomName(teamId, extra);
  }
}

const shift = (date: IsoDate, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** Someone, with one phone to begin with, and every puzzle they've been shown. */
export class Person {
  readonly shown = new Map<PuzzleKey, string>();
  readonly phone: Phone;
  constructor(
    readonly world: World,
    readonly name: string,
  ) {
    this.phone = new Phone(this);
  }

  see(view: PlayerView, game: string, date: IsoDate): PuzzleKey {
    const key = this.world.puzzleOf(view, date);
    const before = this.shown.get(key);
    if (before !== undefined && before !== game && !this.world.mayRepeat) {
      throw new Error(`${this.name} has seen ${key} in ${before}, and now in ${game}`);
    }
    this.shown.set(key, game);
    return key;
  }

  /** The hint they spelled went out with an invite, so that's the game it was for. */
  sentOpening(game: string): void {
    for (const [key, was] of this.shown) if (was === 'opening') this.shown.set(key, game);
  }
}

export class Phone {
  private readonly cookies = new Map<string, string>();
  timeZone = 'UTC';
  constructor(readonly person: Person) {}

  private get world() {
    return this.person.world;
  }

  private async ask(path: string, body?: object, headers: Record<string, string> = {}) {
    const request = new Request(ORIGIN + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        origin: ORIGIN,
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...headers,
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const { env } = this.world;
    const response =
      (await handleVisit(request, env)) ??
      (await handleLive(request, env)) ??
      (await handleLab(request, env)) ??
      (await handleOpening(request, env)) ??
      (await handleOnePhone(request, env)) ??
      (await handleDownToOne(request, env)) ??
      (await handleBotGame(request, env));
    if (!response) throw new Error(`Nothing answers ${path}`);
    for (const cookie of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }

  private async read<T>(path: string, body?: object): Promise<T> {
    const response = await this.ask(path, body);
    if (!response.ok) throw new Error(`${path.split('?')[0] ?? ''}: ${response.status}`);
    return response.json<T>();
  }

  get today(): IsoDate {
    return new Date().toISOString().slice(0, 10);
  }

  /** Opens the site, as the app tells the server once a day. `isNew` is what the phone remembers. */
  async visit({ isNew = false, invited = false, userAgent = 'iPhone' } = {}): Promise<void> {
    await this.ask('/api/visit', { new: isNew, invited }, { 'user-agent': userAgent });
  }

  /** The words for a hint to send with an invite. */
  async opening(): Promise<PuzzleKey> {
    const { puzzle, view } = await this.read<{ puzzle: PuzzleKey; view: PlayerView }>(
      '/api/opening',
    );
    this.person.see(view, 'opening', this.today);
    return puzzle;
  }

  /** Starts a team by spelling a hint, or without one ("Just send a link"). */
  async invite(withHint = true): Promise<TeamInfo & { link: string }> {
    const hint = withHint ? { puzzle: await this.opening(), word: 'seat' } : undefined;
    const team = await this.read<TeamInfo>('/api/team', {
      name: this.person.name,
      timeZone: this.timeZone,
      hint,
    });
    if (hint) this.person.sentOpening(extraRoomName(team.id, 1));
    return { ...team, link: team.invite ?? '' };
  }

  /** A fresh link for a team that's already there. */
  async link(teamId: string): Promise<string> {
    return (await this.read<TeamInfo>(`/api/team/invite?team=${teamId}`, {})).invite ?? '';
  }

  /** Opens a link, down to the tiles for a first turn if there's a hint in it from someone else. */
  async open(link: string): Promise<Peeked> {
    const response = await this.ask(`/api/join/${link}`);
    const peeked = await response.json<Peeked>();
    if (peeked.hint && !peeked.own) {
      const { view } = await this.read<{ view: PlayerView }>(`/api/join/${link}/turn`);
      this.person.see(view, extraRoomName(link.split('.')[0] ?? '', 1), this.today);
    }
    return { ...peeked, status: response.status };
  }

  /** Takes the seat, playing `hint` if there's one. It can answer with a team they were on already. */
  join(link: string, hint?: string): Promise<TeamInfo> {
    return this.read<TeamInfo>('/api/join', { code: link, name: this.person.name, hint });
  }

  /** What the server has of this player's scores in Down to one. */
  async solo(): Promise<SoloWord[]> {
    return (await this.read<{ words: SoloWord[] }>('/api/down-to-one')).words;
  }

  /** Sends scores to be kept, and gives the answer's status and what it says there is. */
  async clear(...words: { id: string; bests: string[][] }[]) {
    const response = await this.ask('/api/down-to-one', { words });
    const { words: kept } = await response.json<{ words?: SoloWord[] }>();
    return { status: response.status, kept };
  }

  /** Says they've given a hint. */
  async countPlay(): Promise<number> {
    return (await this.ask('/api/down-to-one/played', {})).status;
  }

  /** Says what happened in a game with the bot. */
  async countBot(game: object): Promise<number> {
    return (await this.ask('/api/bot-game', game)).status;
  }

  get hasCookie(): boolean {
    return this.cookies.size > 0;
  }

  teams(): Promise<TeamInfo[]> {
    return this.read<TeamInfo[]>('/api/teams');
  }

  stats(teamId: string): Promise<TeamStats> {
    return this.read<TeamStats>(`/api/team/stats?team=${teamId}`);
  }

  /** The games this pair has finished, from the one after `after`. */
  async past(teamId: string, after?: string): Promise<PastGames> {
    const query = after === undefined ? '' : `&after=${after}`;
    const page = await this.read<PastGames>(`/api/team/games?team=${teamId}${query}`);
    for (const { view, extra, date } of page.games) {
      this.person.see(view, this.world.gameId(teamId, extra, date), date);
    }
    return page;
  }

  /** The same list for a phone that has `have` already. Those come without their words. */
  known(teamId: string, have: readonly string[]): Promise<SentGames> {
    return this.read<SentGames>(`/api/team/games?team=${teamId}&have=${have.join(',')}`);
  }

  async start(teamId: string): Promise<Today> {
    const today = await this.read<Today>(`/api/team/today?team=${teamId}`);
    const { extras } = this.world.team(teamId);
    const see = (view: PlayerView | null, date: IsoDate, extra?: number) => {
      if (view) this.person.see(view, this.world.gameId(teamId, extra, date), date);
    };
    see(today.view, today.date);
    if (today.yesterday) see(today.yesterday.view, today.yesterday.date, today.yesterday.extra);
    if (today.extra) {
      // By its words, as the team may have finished it or taken in another since.
      const key = this.world.puzzleOf(today.extra, today.date);
      const which = extras?.findLastIndex((g) => extraKey(g) === key) ?? -1;
      see(today.extra, today.date, which + 1);
    }
    return today;
  }

  /** "Play again": finds the extra game that's going, or starts one. */
  again(teamId: string): Promise<TeamInfo> {
    return this.read<TeamInfo>(`/api/team/extra?team=${teamId}`, {});
  }

  /** Opens a game's room, as the turn screen does. */
  async room(teamId: string, which: { extra?: number; date?: IsoDate } = {}): Promise<Room> {
    const query = which.extra ? `&extra=${which.extra}` : which.date ? `&date=${which.date}` : '';
    const response = (await this.ask(`/api/room?team=${teamId}${query}`, undefined, {
      upgrade: 'websocket',
    })) as unknown as { status: number; webSocket: FakeSocket | null };
    if (!response.webSocket) throw new Error(`/api/room: ${response.status}`);
    return new Room(this.person, teamId, response.webSocket);
  }

  /** Opens a game in the lab, or gives the status it was turned away with. */
  async lab(game: string, teamId: string): Promise<FakeSocket | number> {
    const response = (await this.ask(`/api/lab/${game}/room?team=${teamId}`, undefined, {
      upgrade: 'websocket',
    })) as unknown as { status: number; webSocket: FakeSocket | null };
    return response.webSocket ?? response.status;
  }

  /** Opens whatever this pair plays now: the invite's game, then the day's. */
  async play(teamId: string): Promise<Room> {
    const team = (await this.teams()).find((t) => t.id === teamId);
    if (!team) throw new Error('Not on that team');
    const { extra } = team;
    return this.room(teamId, extra?.today && extra.open !== null ? { extra: extra.open } : {});
  }

  async onePhone(date = this.today): Promise<PuzzleKey> {
    const { words } = await this.read<{ words: { word: string }[] }>(`/api/puzzle/${date}`);
    const view = { seat: 1, words: { 1: null, 2: words[1]?.word ?? '' } } as PlayerView;
    return this.person.see(view, `one-phone:${date}`, date);
  }

  /** A second phone of theirs that knows nothing yet. */
  another(): Phone {
    return new Phone(this.person);
  }

  /** Another phone with the cookies this one has now. */
  copy(): Phone {
    const phone = this.another();
    for (const [name, value] of this.cookies) phone.cookies.set(name, value);
    return phone;
  }

  async leave(teamId: string): Promise<void> {
    await this.ask(`/api/team/leave?team=${teamId}`, {});
  }

  /** Brings this phone's teams over to `other`, as the Home Screen app's code does. */
  async bringTo(other: Phone): Promise<void> {
    const { code } = await this.read<{ code: string }>('/api/teams/code', {});
    await other.read('/api/teams/bring', { code });
  }

  /** The link behind a four-letter code. */
  async enter(code: string): Promise<string> {
    return (await this.read<{ invite: string }>(`/api/code/${code}`)).invite;
  }

  /** Clears whose phone it is, but not the teams: as it was before players had lists. */
  forgetPlayer(): void {
    this.cookies.delete('player');
  }
}

type View = Extract<ServerMessage, { type: 'view' }>;

/** A phone with a game open. */
export class Room {
  view: View | null = null;
  /** Every view this phone has been sent, oldest first. */
  readonly views: View[] = [];
  /** Where the game went, if it's on another team now. */
  moved: { team: string; extra: number } | null = null;
  private changed: (() => void)[] = [];
  private refused = '';

  constructor(
    private readonly person: Person,
    readonly teamId: string,
    private readonly socket: FakeSocket,
  ) {
    for (const message of socket.inbox) this.hear(message as ServerMessage);
    socket.onMessage = (message) => {
      this.hear(message as ServerMessage);
    };
  }

  private hear(message: ServerMessage): void {
    if (message.type === 'view') {
      this.views.push(message);
      const { world } = this.person;
      const game = world.gameId(this.teamId, message.extra, message.date);
      this.person.see(message.view, game, message.date);
      this.view = message;
    }
    if (message.type === 'game-moved') this.moved = message;
    if (message.type === 'refused') this.refused = message.reason;
    for (const tell of this.changed.splice(0)) tell();
  }

  /** Waits for the phone to show this many turns. */
  async reach(turns: number): Promise<void> {
    while (this.game.turns.length < turns) {
      await new Promise<void>((resolve) => this.changed.push(resolve));
      if (this.refused) throw new Error(`Refused: ${this.refused}`);
    }
  }

  get seat(): Seat {
    return this.game.seat;
  }

  /** The view, once there's a game here. */
  get game(): PlayerView {
    if (!this.view) throw new Error('No game here yet');
    return this.view.view;
  }

  get puzzle(): PuzzleKey {
    return this.person.world.puzzleOf(this.game, this.view?.date ?? '');
  }

  get mine(): boolean {
    return this.view !== null && !this.over && currentSeat(this.game) === this.seat;
  }

  get over(): boolean {
    return this.view !== null && this.game.status !== 'playing';
  }

  private async send(move: Move): Promise<void> {
    const turns = this.game.turns.length + 1;
    this.socket.send(JSON.stringify({ type: 'move', turn: moveNumber(this.game), move }));
    await this.reach(turns);
  }

  /** A turn: a hint, or the right answer to finish. */
  async turn(finish = false): Promise<void> {
    const { game } = this;
    const date = this.view?.date ?? '';
    if (finish && !game.solved[this.seat]) {
      await this.send({ kind: 'guess', word: this.person.world.answerTo(game, date) });
    } else if (game.solved[partnerOf(this.seat)]) await this.send({ kind: 'pass' });
    else {
      const said = game.turns.flatMap((t) =>
        t.kind === 'hint' && t.seat === this.seat ? [t.word] : [],
      );
      await this.send({ kind: 'hint', word: HINTS.find((w) => !said.includes(w)) ?? '' });
    }
  }

  /** Whether the server still has this phone's connection. */
  get open(): boolean {
    return this.socket.readyState === FakeSocket.OPEN;
  }

  close(): void {
    this.socket.close();
  }
}

/** Plays a game out between two phones that have it open. */
export async function finish(a: Room, b: Room): Promise<void> {
  while (!a.over || !b.over) {
    const [mover, other] = a.mine ? [a, b] : [b, a];
    if (!mover.mine) throw new Error('It’s nobody’s turn');
    await mover.turn(true);
    await other.reach(mover.game.turns.length);
  }
}
