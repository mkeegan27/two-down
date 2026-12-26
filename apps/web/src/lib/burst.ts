/**
 * The burst when a game is won. Each player has been holding the letters of
 * the other's word all game, and the win sends them home, one at a time, each
 * landing on its note of the tune the two words make (`tune.ts`). On two
 * phones, the letters you held jump up into your partner's word, and yours
 * drop in from the top, so it reads the same wherever the two of you sit. On
 * one phone, both words come off the table. Then the two words meet with a
 * bump on the last chord, yours from below, your partner's from above.
 *
 * Nothing is random: each tile's flight comes from its place in the word, so
 * both phones keep the same time with nothing sent between them. Positions
 * are in CSS px from the middle of this screen, and times in ms from when it opens.
 */

import type { Seat } from '@two-down/game';
import { composeTune } from './tune';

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
  /** How it gets home: up off this table, or dropped in from the other phone. */
  path: 'across' | 'in';
  /** When it lands, on its note. */
  landAt: number;
  /** How far it spins to the left (below 0) or right on the way, from -1 to 1. */
  spin: number;
  /** -1 for the upper word, 1 for the lower. */
  side: -1 | 1;
  /** How far from the middle of its word, in tiles. */
  fromMiddle: number;
  /** How far its middle is from the middle of the screen when the words touch. */
  touch: number;
  /** When the two words meet, on the last chord. The same for every tile. */
  meetAt: number;
}

/** The loose letters are seen for a moment, and the first one lands. */
export const FIRST_NOTE_MS = 560;
/** Off the table to its place. */
const ACROSS_MS = 380;
/** Down from the top. */
const IN_MS = 350;
/** The end of a landing: a small bounce as the block hits the table. */
const SETTLE_MS = 140;
/** The words draw back, then meet. */
const MEET_MS = 200;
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
  const tune = composeTune(words);
  /** Three rows of loose letters, under where the words will be if there's room. */
  const loose = step + (seat === null ? 0 : 6);
  const heapY = Math.max(
    0,
    Math.min(step + APART + 24 + loose + size / 2, height / 2 - loose - size / 2 - 20),
  );
  return ([1, 2] as const).flatMap((owner) => {
    const word = Array.from(words[owner]);
    const cols = Math.ceil(word.length / 3);
    const path = owner === seat ? 'in' : 'across';
    // Your own word is the one nearer you. On one phone, player 1's is on top.
    const side = path === 'in' || (seat === null && owner === 2) ? 1 : -1;
    // On one phone the two loose heaps sit side by side.
    const heapX = seat === null ? (owner === 2 ? -1 : 1) * step * 1.7 : 0;
    return word.map((letter, i): BurstTile => {
      const seed = i + owner * 50;
      const end = {
        x: (i - (word.length - 1) / 2) * step,
        y: side * (step / 2 + 1),
        angle: 0,
        lift: 1,
      };
      const x = heapX + (Math.floor(i / 3) - (cols - 1) / 2) * loose + (scatter(seed) - 0.5) * 12;
      const y = heapY + ((i % 3) - 1) * loose + (scatter(seed + 7) - 0.5) * 16;
      return {
        letter,
        start:
          path === 'in'
            ? // Just out of sight, even mid-spin.
              { ...end, x: end.x * 0.65, y: -(height / 2 + size) }
            : { x, y, angle: (scatter(seed + 13) - 0.5) * 34, lift: 1 },
        end,
        path,
        landAt: FIRST_NOTE_MS + (tune.words[owner][i]?.at ?? 0),
        spin: (scatter(seed + 31) - 0.5) * 2,
        side,
        fromMiddle: Math.abs(i - (word.length - 1) / 2),
        touch: size / 2,
        meetAt: FIRST_NOTE_MS + tune.end,
      };
    });
  });
}

/** When the two words meet. */
export function meetMs(tiles: readonly BurstTile[]): number {
  return tiles[0]?.meetAt ?? 0;
}

/** How long it all takes, until the last tile is at rest. */
export function burstMs(tiles: readonly BurstTile[]): number {
  return meetMs(tiles) + Math.max(...tiles.map((t) => t.fromMiddle)) * RIPPLE_MS + RECOIL_MS;
}

/** Where a tile is, `ms` after the screen opens. */
export function spotAt(tile: BurstTile, ms: number): Spot {
  const flight = tile.path === 'in' ? IN_MS : ACROSS_MS;
  const u = (ms - tile.landAt) / flight + 1;
  if (u <= 0) return tile.start;
  if (u < 1) return tile.path === 'in' ? dropIn(tile, u) : across(tile, u);
  const inWord = ms < tile.meetAt - MEET_MS ? waiting(tile) : meeting(tile, ms - tile.meetAt);
  // The last letters are still settling as the words draw back.
  const settled = Math.min(1, (ms - tile.landAt) / SETTLE_MS);
  return { ...inWord, y: inWord.y - Math.sin(settled * Math.PI) * 7 };
}

/** Where a tile waits, in its word, for the words to meet. */
function waiting({ end, side }: BurstTile): Spot {
  return { ...end, y: end.y + side * APART };
}

/** Tossed up off the table in an arc, and down into its place. */
function across(tile: BurstTile, u: number): Spot {
  const { start, spin } = tile;
  const to = waiting(tile);
  const go = u * u * (3 - 2 * u);
  const air = Math.sin(u * Math.PI);
  return {
    x: start.x + (to.x - start.x) * go,
    y: start.y + (to.y - start.y) * go - air * 60,
    angle: start.angle * (1 - go) + spin * 24 * air,
    lift: 1 + 0.22 * air,
  };
}

/** Falls in from the top and lands in place. */
function dropIn(tile: BurstTile, u: number): Spot {
  const { start, spin } = tile;
  const to = waiting(tile);
  return {
    x: start.x + (to.x - start.x) * u,
    y: start.y + (to.y - start.y) * u ** 1.6,
    angle: spin * 120 * (1 - u) ** 2,
    lift: 1 + 0.35 * (1 - u),
  };
}

/** The two words draw back, bump, and knock apart from the middle out. `t` is 0 as they touch. */
function meeting(tile: BurstTile, t: number): Spot {
  const { end, side, touch, fromMiddle } = tile;
  const hit = side * touch;
  if (t < 0) {
    const u = 1 + t / MEET_MS;
    const from = waiting(tile).y;
    return { ...end, y: from + (hit - from) * (2.8 * u ** 3 - 1.8 * u ** 2) };
  }
  const since = t - fromMiddle * RIPPLE_MS;
  if (since <= 0) return { ...end, y: hit };
  const u = Math.min(1, since / RECOIL_MS);
  const knock = Math.sin(u * Math.PI) * 14;
  return { ...end, y: hit + (end.y - hit) * u + side * knock, lift: 1 + (knock / 14) * 0.08 };
}
