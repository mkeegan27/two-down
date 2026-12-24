/**
 * The burst when a game is won. Each player has been holding the letters of
 * the other's word all game, and the win sends them home. On two phones each
 * player's letters leap off the top of their screen, and the word they solved
 * drops in from the top of the other. Up and over reads the same wherever the
 * two of you sit, so no phone has to be on a particular side. On one phone,
 * both words land there. Then the two words meet with a bump, on every phone:
 * yours from below, your partner's from above.
 *
 * Nothing is random: each tile's flight comes from its place in the word, so
 * both phones keep the same time with nothing sent between them. Positions
 * are in CSS px from the middle of this screen.
 */

import type { Seat } from '@two-down/game';

export interface Spot {
  x: number;
  y: number;
  angle: number;
  /** 1 on the table, more in the air. */
  lift: number;
}

export interface BurstTile {
  letter: string;
  /** Loose on the table, or above the screen if it's on its way from the other phone. */
  start: Spot;
  /** In its place in the solved word, with the two words together. */
  end: Spot;
  /**
   * How it gets home: thrown across this screen, dropped in from the other
   * phone, or tossed to the other phone and back with the finished word.
   */
  path: 'across' | 'in' | 'out';
  /** How long after the first tile it sets off, in ms. */
  delay: number;
  /** How far up (below 0) or down it's thrown, from -1 to 1. */
  throwY: number;
  /** The same, sideways. */
  throwX: number;
  /** -1 for the upper word, 1 for the lower. */
  side: -1 | 1;
  /** How far from the middle of its word, in tiles. */
  fromMiddle: number;
  /** How far its middle is from the middle of the screen when the words touch. */
  touch: number;
  /** The height just out of sight above the screen. */
  above: number;
  /** When its word sets off to meet the other, in ms. The same for every tile. */
  meetAt: number;
}

/** Loose letters to their places, on one phone. */
const FLIGHT_MS = 720;
/** Off the top of one phone, then down onto the other. */
const OUT_MS = 370;
const IN_MS = 350;
const STAGGER_MS = 34;
/** The end of a landing: a small bounce as the block hits the table. */
const SETTLE_MS = 140;
/** The words draw back, then meet. */
const MEET_MS = 260;
/** They knock apart, from the middle out, and come to rest. */
const RECOIL_MS = 260;
const RIPPLE_MS = 28;
/** How far each word waits from its final place before they meet. */
const APART = 34;
const TILE_GAP = 6;
const MAX_TILE = 46;

/** A number from 0 to 1 that looks picked by chance, and always comes out the same. */
function scatter(seed: number): number {
  const n = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return n - Math.floor(n);
}

export function burstTileSize(words: Record<Seat, string>, width: number): number {
  const letters = Math.max(words[1].length, words[2].length);
  return Math.min(
    MAX_TILE,
    Math.floor((Math.min(width, 544) - 32 + TILE_GAP) / letters) - TILE_GAP,
  );
}

/** Every tile in the burst. `seat` is whose phone this is, or null for one phone. */
export function layBurst(
  words: Record<Seat, string>,
  seat: Seat | null,
  { width, height }: { width: number; height: number },
): BurstTile[] {
  const size = burstTileSize(words, width);
  const step = size + TILE_GAP;
  /** Just out of sight, even mid-spin. */
  const above = -(height / 2 + size);
  const longest = Math.max(words[1].length, words[2].length);
  const flight = seat === null ? FLIGHT_MS : OUT_MS + IN_MS;
  const meetAt = (longest - 1) * STAGGER_MS + flight + SETTLE_MS;
  return ([1, 2] as const).flatMap((owner) => {
    const word = Array.from(words[owner]);
    const cols = Math.ceil(word.length / 3);
    const path = seat === null ? 'across' : owner === seat ? 'in' : 'out';
    // Your own word is the one nearer you. On one phone, player 1's is on top.
    const side = path === 'out' || (path === 'across' && owner === 1) ? -1 : 1;
    // On one phone the two loose heaps sit side by side.
    const heap = seat === null ? (owner === 2 ? -1 : 1) * step * 1.7 : 0;
    const loose = seat === null ? step : step + 10;
    return word.map((letter, i): BurstTile => {
      const seed = i + owner * 50;
      const x = heap + (Math.floor(i / 3) - (cols - 1) / 2) * loose + (scatter(seed) - 0.5) * 12;
      return {
        letter,
        start: {
          x,
          y: path === 'in' ? above : ((i % 3) - 1) * loose + (scatter(seed + 7) - 0.5) * 16,
          angle: (scatter(seed + 13) - 0.5) * 34,
          lift: 1,
        },
        end: {
          x: (i - (word.length - 1) / 2) * step,
          y: side * (step / 2 + 1),
          angle: 0,
          lift: 1,
        },
        path,
        delay: (owner === 1 ? i : word.length - 1 - i) * STAGGER_MS,
        throwY: (scatter(seed + 23) - 0.5) * 2,
        throwX: (scatter(seed + 31) - 0.5) * 2,
        side,
        fromMiddle: Math.abs(i - (word.length - 1) / 2),
        touch: size / 2,
        above,
        meetAt,
      };
    });
  });
}

/** When the two words meet, from the first tile moving. */
export function meetMs(tiles: readonly BurstTile[]): number {
  return (tiles[0]?.meetAt ?? 0) + MEET_MS;
}

/** How long it all takes, from the first tile moving to the last one at rest. */
export function burstMs(tiles: readonly BurstTile[]): number {
  return meetMs(tiles) + Math.max(...tiles.map((t) => t.fromMiddle)) * RIPPLE_MS + RECOIL_MS;
}

/** Where a tile is, `ms` after the burst starts. */
export function spotAt(tile: BurstTile, ms: number): Spot {
  if (ms >= tile.meetAt) return meeting(tile, ms - tile.meetAt);
  const t = ms - tile.delay;
  if (t <= 0) return tile.start;
  if (tile.path === 'across') return across(tile, t);
  return tile.path === 'in' ? dropIn(tile, t - OUT_MS) : tossOut(tile, t);
}

/** Where a tile waits, in its word, for the words to meet. */
function waiting({ end, side }: BurstTile): Spot {
  return { ...end, y: end.y + side * APART };
}

/** A block hitting the table, `t` ms after it lands. */
function settle(spot: Spot, t: number): Spot {
  const u = Math.min(1, t / SETTLE_MS);
  return { ...spot, y: spot.y - Math.sin(u * Math.PI) * 7 };
}

/** One phone: it leaves fast and lands fast, and hangs a little in between. */
function across(tile: BurstTile, t: number): Spot {
  const { start, throwX, throwY } = tile;
  const to = waiting(tile);
  if (t >= FLIGHT_MS) return settle(to, t - FLIGHT_MS);
  const u = t / FLIGHT_MS;
  const back = Math.sign(start.x - to.x) * 50;
  // A curve pulled wide by two points.
  const curve = (a: number, b: number, c: number, d: number) =>
    (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u ** 2 * c + u ** 3 * d;
  return {
    x: curve(start.x, start.x + back + throwX * 260, to.x + throwX * 200, to.x),
    y: curve(start.y, start.y + throwY * 330, to.y + throwY * 300, to.y),
    angle: start.angle * (1 - u) + (throwY > 0 ? 360 : -360) * u,
    lift: 1 + Math.sin(u * Math.PI) * 0.45,
  };
}

/** Two phones: a letter you held dips, then leaps off the top. */
function tossOut({ start, throwX, above }: BurstTile, t: number): Spot {
  const u = Math.min(1, t / OUT_MS);
  const rise = 2.4 * u ** 3 - 1.4 * u ** 2;
  return {
    x: start.x + throwX * 40 * u,
    y: start.y + (above - start.y) * rise,
    angle: start.angle + throwX * 200 * u ** 2,
    lift: 1 + 0.35 * u,
  };
}

/** Two phones: a letter of your word falls in from the top and lands in place. */
function dropIn(tile: BurstTile, t: number): Spot {
  const { start, throwX } = tile;
  const to = waiting(tile);
  if (t <= 0) return start;
  if (t >= IN_MS) return settle(to, t - IN_MS);
  const u = t / IN_MS;
  return {
    x: start.x + (to.x - start.x) * u,
    y: start.y + (to.y - start.y) * u ** 1.6,
    angle: throwX * 200 * (1 - u) ** 2,
    lift: 1 + 0.35 * (1 - u),
  };
}

/** The two words draw back, bump, and knock apart from the middle out. */
function meeting(tile: BurstTile, t: number): Spot {
  const { end, side, touch, fromMiddle, path, above } = tile;
  const hit = side * touch;
  if (t < MEET_MS) {
    const u = t / MEET_MS;
    // Your partner's word comes all the way from their phone; the others are waiting here.
    if (path === 'out') return { ...end, y: above + (hit - above) * u ** 2 };
    const from = waiting(tile).y;
    return { ...end, y: from + (hit - from) * (2.8 * u ** 3 - 1.8 * u ** 2) };
  }
  const since = t - MEET_MS - fromMiddle * RIPPLE_MS;
  if (since <= 0) return { ...end, y: hit };
  const u = Math.min(1, since / RECOIL_MS);
  const knock = Math.sin(u * Math.PI) * 14;
  return { ...end, y: hit + (end.y - hit) * u + side * knock, lift: 1 + (knock / 14) * 0.08 };
}
