import { describe, expect, it } from 'vitest';
import { burstMs, burstTileSize, FIRST_NOTE_MS, layBurst, meetMs, spotAt } from './burst';
import { composeTune } from './tune';

const words = { 1: 'dolphin', 2: 'harvest' };
const SCREEN = { width: 320, height: 568 };

/** The letters on this screen, left to right, `ms` after the burst starts. */
function onScreen(seat: 1 | 2 | null, ms: number) {
  return layBurst(words, seat, SCREEN)
    .map((tile) => ({ letter: tile.letter, ...spotAt(tile, ms) }))
    .filter(({ y }) => Math.abs(y) < SCREEN.height / 2)
    .sort((a, b) => a.x - b.x);
}

/** The words on this screen, top to bottom. */
function rows(seat: 1 | 2 | null, ms: number): string[] {
  const tiles = onScreen(seat, ms);
  const heights = [...new Set(tiles.map((t) => Math.round(t.y)))].sort((a, b) => a - b);
  return heights.map((y) =>
    tiles
      .filter((t) => Math.round(t.y) === y)
      .map((t) => t.letter)
      .join(''),
  );
}

const lay = (seat: 1 | 2 | null) => layBurst(words, seat, SCREEN);

describe('the burst when a game is won', () => {
  it('starts with the letters you held, and has both words down before they meet', () => {
    for (const [seat, held, solved] of [
      [1, words[2], words[1]],
      [2, words[1], words[2]],
    ] as const) {
      expect(
        onScreen(seat, 0)
          .map((t) => t.letter)
          .sort(),
      ).toEqual(Array.from(held).sort());
      expect(rows(seat, meetMs(lay(seat)) - 1)).toEqual([held, solved]);
    }
  });

  it('lands each letter on its note, at the same moment on every phone', () => {
    const tune = composeTune(words);
    for (const seat of [1, 2, null] as const) {
      expect(lay(seat).map((t) => t.landAt - FIRST_NOTE_MS)).toEqual(
        [...tune.words[1], ...tune.words[2]].map((n) => n.at),
      );
      expect(meetMs(lay(seat)) - FIRST_NOTE_MS).toBe(tune.end);
    }
  });

  it('ends with both words on every phone, your own nearer you', () => {
    expect(rows(1, burstMs(lay(1)))).toEqual([words[2], words[1]]);
    expect(rows(2, burstMs(lay(2)))).toEqual([words[1], words[2]]);
    expect(rows(null, burstMs(lay(null)))).toEqual([words[1], words[2]]);
  });

  it('bumps the words together at the same moment on both phones', () => {
    expect(meetMs(lay(1))).toBe(meetMs(lay(2)));
    for (const seat of [1, 2, null] as const) {
      const tiles = lay(seat);
      const size = burstTileSize(words, SCREEN.width);
      const heights = tiles.map((t) => spotAt(t, meetMs(tiles)).y);
      expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(size);
    }
  });

  it('never jumps', () => {
    for (const seat of [1, 2, null] as const) {
      const tiles = lay(seat);
      for (const tile of tiles) {
        for (let ms = 0; ms <= burstMs(tiles) + 50; ms += 1) {
          const [a, b] = [spotAt(tile, ms), spotAt(tile, ms + 1)];
          // Off the top, a tile may move without being seen.
          if (Math.min(a.y, b.y) < -SCREEN.height / 2 - 20) continue;
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(6);
        }
      }
    }
  });

  it('starts and ends with every tile fully on the narrowest phone, at any length', () => {
    for (const word of ['velvet', 'harvest', 'dolphins']) {
      const pair = { 1: word, 2: word };
      const half = burstTileSize(pair, SCREEN.width) / 2;
      for (const seat of [1, 2, null] as const) {
        for (const { start, end } of layBurst(pair, seat, SCREEN)) {
          for (const { x } of [start, end]) {
            expect(Math.abs(x) + half).toBeLessThan(SCREEN.width / 2);
          }
        }
      }
    }
  });
});
