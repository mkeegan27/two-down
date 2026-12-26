/**
 * The hint party: a prototype for 3 to 8 phones, reached only from the lab.
 *
 * Each round, one player can't see the word. Everyone else secretly spells a
 * hint from the same tiles: the word's letters plus four decoys. Hints that
 * match cancel out. The rest show one at a time, shortest first, colored like
 * any 2 Down hint, and the guesser gets one guess at each. When they get it,
 * they score a point, and so does whoever's hint was showing.
 *
 * Every player guesses the same number of times. Robots can fill empty places.
 *
 * State is plain JSON so the server can store it as is. Moves never mutate it.
 * Kept out of the package's main entry, so the daily game never loads it.
 */

import { colorWord, type TileColor } from './color.ts';
import type { Lexicon, PuzzleWord } from './game.ts';
import { MIN_HINT_LENGTH } from './index.ts';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

const ROBOT_NAMES = ['Bolt', 'Cog', 'Rusty', 'Widget', 'Sprocket', 'Dial', 'Gizmo'];

export interface PartyPlayer {
  id: number;
  name: string;
  robot: boolean;
  score: number;
  /** How many rounds they've been the guesser this game. */
  goes: number;
}

export interface PartyHint {
  by: number;
  word: string;
}

export interface ShownHint extends PartyHint {
  colors: TileColor[];
}

/** Hints that matched, and everyone who sent one. */
export interface Clash {
  word: string;
  by: number[];
}

/**
 * - `solved`: the guesser got it.
 * - `missed`: they ran out of hints.
 * - `clash`: every hint matched another, so there was nothing to show.
 * - `skipped`: the guesser left, or the others moved on without them.
 */
export type RoundEnd = 'solved' | 'missed' | 'clash' | 'skipped';

export interface PartyRound {
  secret: PuzzleWord;
  guesser: number;
  /** Who's hinting. Someone who arrives partway waits for the next round. */
  hinters: number[];
  /** In the order they were sent. */
  sent: PartyHint[];
  /** The hints that count, in the order they show. Set once hinting closes. */
  queue: ShownHint[];
  clashes: Clash[];
  /** How many of `queue` are showing. */
  shown: number;
  /** Wrong guesses, in order. */
  misses: string[];
  end: RoundEnd | null;
}

export type PartyPhase = 'lobby' | 'hint' | 'guess' | 'shown' | 'over';

export interface PartyGame {
  phase: PartyPhase;
  players: PartyPlayer[];
  nextId: number;
  /** How many times each player guesses in this game. */
  goes: number;
  /** Rounds started this game. */
  rounds: number;
  round: PartyRound | null;
}

export type PartyError =
  | 'full'
  | 'not-now'
  | 'need-players'
  | 'too-short'
  | 'not-in-hand'
  | 'not-a-word'
  | 'gives-away-secret'
  | 'wrong-length'
  | 'already-guessed';

export type PartyResult =
  { ok: true; game: PartyGame } | { ok: false; error: PartyError; detail?: string };

const no = (error: PartyError, detail?: string): PartyResult => ({
  ok: false,
  error,
  ...(detail !== undefined && { detail }),
});
const yes = (game: PartyGame): PartyResult => ({ ok: true, game });

export const newParty = (): PartyGame => ({
  phase: 'lobby',
  players: [],
  nextId: 1,
  goes: 1,
  rounds: 0,
  round: null,
});

/** Adds a person, or a robot when no name is given. The new player is last in `players`. */
export function addPlayer(game: PartyGame, name: string | null): PartyResult {
  if (game.players.length >= MAX_PLAYERS) return no('full');
  const taken = new Set(game.players.map((p) => p.name.toLowerCase()));
  const base = name ?? ROBOT_NAMES.find((n) => !taken.has(n.toLowerCase())) ?? 'Robot';
  // Two Sams would make the scores unreadable.
  let unique = base;
  for (let n = 2; taken.has(unique.toLowerCase()); n++) unique = `${base} ${n}`;
  const player = { id: game.nextId, name: unique, robot: name === null, score: 0, goes: 0 };
  return yes({ ...game, players: [...game.players, player], nextId: game.nextId + 1 });
}

/** Takes a player out. If the round can't go on without them, it ends or moves along. */
export function removePlayer(game: PartyGame, id: number): PartyGame {
  const next = { ...game, players: game.players.filter((p) => p.id !== id) };
  const { round } = next;
  if (!round || (next.phase !== 'hint' && next.phase !== 'guess')) return next;
  if (round.guesser === id) return endRound(next, 'skipped');
  if (next.phase === 'guess') return next;
  const hinters = round.hinters.filter((h) => h !== id);
  const sent = round.sent.filter((h) => h.by !== id);
  if (hinters.length === 0) return endRound(next, 'skipped');
  return closeIfReady({ ...next, round: { ...round, hinters, sent } });
}

/**
 * The guesser for the next round, or null once everyone has had their goes:
 * whoever is here and has guessed least, in the order they joined.
 */
export function nextGuesser(game: PartyGame, here: ReadonlySet<number>): number | null {
  const waiting = game.players.filter((p) => here.has(p.id) && p.goes < game.goes);
  waiting.sort((a, b) => a.goes - b.goes || a.id - b.id);
  return waiting[0]?.id ?? null;
}

/** Starts a new game from the lobby or the final scores. */
export function startGame(
  game: PartyGame,
  here: ReadonlySet<number>,
  secret: PuzzleWord,
): PartyResult {
  if (game.phase !== 'lobby' && game.phase !== 'over') return no('not-now');
  const count = game.players.filter((p) => here.has(p.id)).length;
  if (count < MIN_PLAYERS) return no('need-players');
  const fresh: PartyGame = {
    ...game,
    players: game.players.map((p) => ({ ...p, score: 0, goes: 0 })),
    // A small party is over too soon if everyone guesses only once.
    goes: count <= 4 ? 2 : 1,
    rounds: 0,
  };
  return startRound(fresh, here, secret);
}

/** Moves on from a finished round: to the next one, or to the final scores. */
export function nextRound(
  game: PartyGame,
  here: ReadonlySet<number>,
  secret: PuzzleWord,
): PartyResult {
  if (game.phase !== 'shown') return no('not-now');
  if (nextGuesser(game, here) === null) return yes({ ...game, phase: 'over', round: null });
  return startRound(game, here, secret);
}

function startRound(game: PartyGame, here: ReadonlySet<number>, secret: PuzzleWord): PartyResult {
  const guesser = nextGuesser(game, here);
  const playing = game.players.filter((p) => here.has(p.id));
  if (guesser === null || playing.length < MIN_PLAYERS) return no('need-players');
  return yes({
    ...game,
    phase: 'hint',
    rounds: game.rounds + 1,
    players: game.players.map((p) => (p.id === guesser ? { ...p, goes: p.goes + 1 } : p)),
    round: {
      secret,
      guesser,
      hinters: playing.filter((p) => p.id !== guesser).map((p) => p.id),
      sent: [],
      queue: [],
      clashes: [],
      shown: 0,
      misses: [],
      end: null,
    },
  });
}

/** The tiles every hinter spells from, alphabetical so they give nothing away. */
export const partyHand = ({ word, decoys }: PuzzleWord): string[] =>
  Array.from(word + decoys).sort();

/** Whether `word` can be spelled from `hand`, or the first letter that can't. */
export function missingLetter(word: string, hand: readonly string[]): string | null {
  const left = [...hand];
  for (const letter of word) {
    const i = left.indexOf(letter);
    if (i < 0) return letter;
    left.splice(i, 1);
  }
  return null;
}

export function sendHint(game: PartyGame, by: number, raw: string, lexicon: Lexicon): PartyResult {
  const { round } = game;
  if (game.phase !== 'hint' || !round?.hinters.includes(by)) return no('not-now');
  if (round.sent.some((h) => h.by === by)) return no('not-now');
  const word = raw.trim().toLowerCase();
  if (word.length < MIN_HINT_LENGTH) return no('too-short');
  const missing = missingLetter(word, partyHand(round.secret));
  if (missing !== null) return no('not-in-hand', missing);
  if (!lexicon.isWord(word)) return no('not-a-word', word);
  if (word.includes(round.secret.word)) return no('gives-away-secret', word);
  return yes(closeIfReady({ ...game, round: { ...round, sent: [...round.sent, { by, word }] } }));
}

/**
 * Moves on without whoever is holding things up. While hinting, someone who
 * has sent theirs closes it with the hints that are in. While guessing, the
 * others can give up on a guesser who's gone.
 */
export function hurry(game: PartyGame, by: number, here: ReadonlySet<number>): PartyResult {
  const { round } = game;
  if (!round) return no('not-now');
  if (!here.has(round.guesser) && round.guesser !== by) {
    if (game.phase === 'hint' || game.phase === 'guess') return yes(endRound(game, 'skipped'));
  }
  if (game.phase !== 'hint' || !round.sent.some((h) => h.by === by)) return no('not-now');
  return yes(closeHints(game));
}

function closeIfReady(game: PartyGame): PartyGame {
  const { round } = game;
  return round && round.sent.length >= round.hinters.length ? closeHints(game) : game;
}

/** Cancels matching hints and lines up the rest, shortest first, then first sent. */
function closeHints(game: PartyGame): PartyGame {
  const { round } = game;
  if (!round) return game;
  const senders = new Map<string, number[]>();
  for (const { word, by } of round.sent) senders.set(word, [...(senders.get(word) ?? []), by]);
  const clashes = [...senders]
    .filter(([, by]) => by.length > 1)
    .map(([word, by]) => ({ word, by }));
  const queue = round.sent
    .filter(({ word }) => senders.get(word)?.length === 1)
    .map((h) => ({ ...h, colors: colorWord(h.word, round.secret.word) }))
    // Sorting is stable, so hints as short as each other stay in the order they were sent.
    .sort((a, b) => a.word.length - b.word.length);
  const next = { ...game, round: { ...round, queue, clashes, shown: Math.min(1, queue.length) } };
  return queue.length === 0 ? endRound(next, 'clash') : { ...next, phase: 'guess' };
}

/** One guess at the hint that's showing. A miss brings on the next hint. */
export function guessWord(game: PartyGame, by: number, raw: string, lexicon: Lexicon): PartyResult {
  const { round } = game;
  if (game.phase !== 'guess' || round?.guesser !== by) return no('not-now');
  const word = raw.trim().toLowerCase();
  const secret = round.secret.word;
  if (word.length !== secret.length) return no('wrong-length');
  if (word !== secret && !lexicon.isWord(word)) return no('not-a-word', word);
  if (round.misses.includes(word)) return no('already-guessed', word);
  if (word !== secret) {
    return yes(nextHint({ ...game, round: { ...round, misses: [...round.misses, word] } }));
  }
  const scorers = [by, round.queue[round.shown - 1]?.by];
  const players = game.players.map((p) =>
    scorers.includes(p.id) ? { ...p, score: p.score + 1 } : p,
  );
  return yes(endRound({ ...game, players }, 'solved'));
}

/** Spends the guess at this hint to see the next one. */
export function passHint(game: PartyGame, by: number): PartyResult {
  if (game.phase !== 'guess' || game.round?.guesser !== by) return no('not-now');
  return yes(nextHint(game));
}

function nextHint(game: PartyGame): PartyGame {
  const { round } = game;
  if (!round) return game;
  if (round.shown >= round.queue.length) return endRound(game, 'missed');
  return { ...game, round: { ...round, shown: round.shown + 1 } };
}

const endRound = (game: PartyGame, end: RoundEnd): PartyGame => ({
  ...game,
  phase: 'shown',
  round: game.round && { ...game.round, end },
});

// What each phone sees.

export interface PartyPlayerView extends PartyPlayer {
  /** Whether their phone is connected. Always true for a robot. */
  here: boolean;
}

export interface PartyRoundView {
  guesser: number;
  hinters: number[];
  /** Who has sent a hint. */
  sent: number[];
  length: number;
  /** The word and tiles. Null for the guesser until the round ends. */
  word: string | null;
  hand: string[] | null;
  /** The hint this player sent. */
  yours: string | null;
  /** The hints showing. Who sent each is null until the round ends, so nobody plays favorites. */
  hints: { word: string; colors: TileColor[]; by: number | null }[];
  /** Hints still face down. */
  toCome: number;
  /** How many hints cancelled out. */
  cancelled: number;
  /** Which ones. Null for the guesser until the round ends. */
  clashes: Clash[] | null;
  misses: string[];
  end: RoundEnd | null;
}

export interface PartyView {
  phase: PartyPhase;
  you: number;
  players: PartyPlayerView[];
  /** This round's number, and how many there'll be if nobody comes or goes. */
  number: number;
  total: number;
  round: PartyRoundView | null;
}

export function partyView(game: PartyGame, you: number, here: ReadonlySet<number>): PartyView {
  const { round } = game;
  const players = game.players.map((p) => ({ ...p, here: here.has(p.id) }));
  const left = players
    .filter((p) => p.here)
    .reduce((sum, p) => sum + Math.max(0, game.goes - p.goes), 0);
  return {
    phase: game.phase,
    you,
    players,
    number: game.rounds,
    total: game.rounds + left,
    round: round && roundView(round, you),
  };
}

function roundView(round: PartyRound, you: number): PartyRoundView {
  const over = round.end !== null;
  const mayLook = over || round.guesser !== you;
  // Once it's over, everyone sees the hints that never came up too.
  const hints = over ? round.queue : round.queue.slice(0, round.shown);
  return {
    guesser: round.guesser,
    hinters: round.hinters,
    sent: round.sent.map((h) => h.by),
    length: round.secret.word.length,
    word: mayLook ? round.secret.word : null,
    hand: mayLook ? partyHand(round.secret) : null,
    yours: round.sent.find((h) => h.by === you)?.word ?? null,
    hints: hints.map(({ word, colors, by }) => ({ word, colors, by: over ? by : null })),
    toCome: round.queue.length - round.shown,
    cancelled: round.clashes.reduce((sum, c) => sum + c.by.length, 0),
    clashes: mayLook ? round.clashes : null,
    misses: round.misses,
    end: round.end,
  };
}

// Between a phone and the party's room.

export type PartyMessage =
  | { type: 'start' }
  | { type: 'next' }
  | { type: 'hint'; word: string }
  | { type: 'guess'; word: string }
  | { type: 'pass' }
  | { type: 'hurry' }
  | { type: 'add-robot' }
  | { type: 'remove-robot'; id: number };

export type PartyReply =
  | { type: 'view'; view: PartyView }
  | { type: 'refused'; reason: PartyError | 'too-fast' | 'bad-message'; detail?: string };

/** A phone's message, or null if it isn't one. */
export function parsePartyMessage(data: string): PartyMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || !('type' in raw)) return null;
  const { type, word, id } = raw as { type: unknown; word?: unknown; id?: unknown };
  switch (type) {
    case 'start':
    case 'next':
    case 'pass':
    case 'hurry':
    case 'add-robot':
      return { type };
    case 'hint':
    case 'guess':
      return typeof word === 'string' && word.length <= 32 ? { type, word } : null;
    case 'remove-robot':
      return typeof id === 'number' ? { type, id } : null;
    default:
      return null;
  }
}

// Robots.

/**
 * A robot's hint: of three words it happens to think of, the one that says
 * the most for its length. `words` are ones people know.
 */
export function robotHint(
  secret: PuzzleWord,
  words: readonly string[],
  random: () => number,
): string | null {
  const hand = partyHand(secret);
  const spelled = words.filter(
    (w) =>
      w.length >= MIN_HINT_LENGTH &&
      w.length <= 6 &&
      missingLetter(w, hand) === null &&
      !w.includes(secret.word),
  );
  const said = (w: string) =>
    colorWord(w, secret.word).reduce(
      (n, c) => n + (c === 'green' ? 2 : c === 'yellow' ? 1 : 0),
      0,
    ) - w.length;
  const thought = Array.from({ length: 3 }, () => spelled[Math.floor(random() * spelled.length)]);
  return thought
    .filter((w) => w !== undefined)
    .reduce<string | null>((best, w) => (best === null || said(w) > said(best) ? w : best), null);
}

/** Few enough possible words that a robot takes a guess rather than wait for another hint. */
const ROBOT_GUESSES_AT = 12;

/** A robot's guess from what's showing, or null to see the next hint. `words` are ones people know. */
export function robotGuess(
  round: PartyRound,
  words: readonly string[],
  random: () => number,
): string | null {
  const hints = round.queue.slice(0, round.shown);
  const { length } = round.secret.word;
  const fits = words.filter(
    (w) =>
      w.length === length &&
      !round.misses.includes(w) &&
      hints.every((h) => colorWord(h.word, w).join() === h.colors.join()),
  );
  const last = round.shown >= round.queue.length;
  if (fits.length === 0 || (!last && fits.length > ROBOT_GUESSES_AT)) return null;
  return fits[Math.floor(random() * fits.length)] ?? null;
}
