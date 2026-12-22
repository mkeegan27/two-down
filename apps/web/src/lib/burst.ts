/**
 * The burst when a game is won. Each player has been holding the letters of
 * the other's word all game, and the win sends them home: on two phones each
 * word leaves the phone that held it and lands on the phone that solved it.
 * On one phone, both words land there.
 *
 * Nothing is random: each tile's flight comes from its place in the word, so
 * both phones show the same burst with nothing sent between them. Positions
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
  /** Loose on the table, before the burst. */
  start: Spot;
  /** In its place in the solved word. */
  end: Spot;
  /** How long after the first tile it sets off, in ms. */
  delay: number;
  /** How far up (below 0) or down it's thrown, from -1 to 1. */
  throwY: number;
  /** The same, sideways. Only when it has nowhere far to go. */
  throwX: number;
}

const FLIGHT_MS = 780;
const STAGGER_MS = 34;
/** The end of a landing: a small bounce as the block hits the table. */
const SETTLE_MS = 170;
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

/**
 * Every tile in the burst. `seat` is whose phone this is, or null for one
 * phone. Seat 1's phone counts as the one on the left.
 */
export function layBurst(
  words: Record<Seat, string>,
  seat: Seat | null,
  width: number,
): BurstTile[] {
  const step = burstTileSize(words, width) + TILE_GAP;
  /** The middle of `s`'s screen, from the middle of this one. */
  const middle = (s: Seat) => (seat === null || s === seat ? 0 : s === 1 ? -width : width);
  return ([1, 2] as const).flatMap((owner) => {
    const holder: Seat = owner === 1 ? 2 : 1;
    const word = Array.from(words[owner]);
    const cols = Math.ceil(word.length / 3);
    // On one phone the two loose heaps sit side by side, and the words land one above the other.
    const heap = middle(holder) + (seat === null ? (holder === 1 ? -1 : 1) * step * 1.7 : 0);
    const row = seat === null ? (owner === 1 ? -0.7 : 0.7) * step : 0;
    const loose = seat === null ? step : step + 10;
    return word.map((letter, i): BurstTile => {
      const seed = i + owner * 50;
      return {
        letter,
        start: {
          x: heap + (Math.floor(i / 3) - (cols - 1) / 2) * loose + (scatter(seed) - 0.5) * 12,
          y: ((i % 3) - 1) * loose + (scatter(seed + 7) - 0.5) * 16,
          angle: (scatter(seed + 13) - 0.5) * 34,
          lift: 1,
        },
        end: {
          x: middle(owner) + (i - (word.length - 1) / 2) * step,
          y: row,
          angle: 0,
          lift: 1,
        },
        // The tiles that land farthest from where they started go first.
        delay: (owner === 1 ? i : word.length - 1 - i) * STAGGER_MS,
        throwY: (scatter(seed + 23) - 0.5) * 2,
        throwX: seat === null ? (scatter(seed + 31) - 0.5) * 2 : 0,
      };
    });
  });
}

/** How long the burst takes, from the first tile moving to the last one settling. */
export function burstMs(tiles: readonly BurstTile[]): number {
  return Math.max(...tiles.map((t) => t.delay)) + FLIGHT_MS + SETTLE_MS;
}

/** Where a tile is, `ms` after the burst starts. */
export function spotAt({ start, end, delay, throwY, throwX }: BurstTile, ms: number): Spot {
  const t = ms - delay;
  if (t <= 0) return start;
  if (t >= FLIGHT_MS) {
    const u = Math.min(1, (t - FLIGHT_MS) / SETTLE_MS);
    return { ...end, y: end.y - Math.sin(u * Math.PI) * 7 };
  }
  // It leaves fast and lands fast, and hangs a little in between: a curve pulled wide by two points.
  const u = t / FLIGHT_MS;
  const back = Math.sign(start.x - end.x) * 50;
  const curve = (a: number, b: number, c: number, d: number) =>
    (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u ** 2 * c + u ** 3 * d;
  return {
    x: curve(start.x, start.x + back + throwX * 260, end.x + throwX * 200, end.x),
    y: curve(start.y, start.y + throwY * 330, end.y + throwY * 300, end.y),
    angle: start.angle * (1 - u) + (throwY > 0 ? 360 : -360) * u,
    lift: 1 + Math.sin(u * Math.PI) * 0.45,
  };
}
