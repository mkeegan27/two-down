import { describe, expect, it } from 'vitest';
import { burstMs, burstTileSize, layBurst, spotAt } from './burst';

const words = { 1: 'dolphin', 2: 'harvest' };
const WIDTH = 320;

/** The letters on this screen, left to right, `ms` after the burst starts. */
function onScreen(seat: 1 | 2 | null, ms: number) {
  return layBurst(words, seat, WIDTH)
    .map((tile) => ({ letter: tile.letter, ...spotAt(tile, ms) }))
    .filter(({ x }) => Math.abs(x) < WIDTH / 2)
    .sort((a, b) => a.x - b.x);
}

describe('the burst when a game is won', () => {
  it('starts with the letters you held and ends with the word you solved', () => {
    for (const [seat, held, solved] of [
      [1, words[2], words[1]],
      [2, words[1], words[2]],
    ] as const) {
      const before = onScreen(seat, 0).map((t) => t.letter);
      expect(before.sort()).toEqual(Array.from(held).sort());
      const after = onScreen(seat, burstMs(layBurst(words, seat, WIDTH)));
      expect(after.map((t) => t.letter).join('')).toBe(solved);
      expect(after.every((t) => t.angle === 0 && Math.abs(t.y) < 0.01)).toBe(true);
    }
  });

  it('lands both words on one phone, one above the other', () => {
    const tiles = onScreen(null, 5000);
    const rows = [...new Set(tiles.map((t) => Math.round(t.y)))].sort((a, b) => a - b);
    expect(rows).toHaveLength(2);
    const read = rows.map((y) =>
      tiles
        .filter((t) => Math.round(t.y) === y)
        .map((t) => t.letter)
        .join(''),
    );
    expect(read).toEqual([words[1], words[2]]);
  });

  it('is the same crossing on both phones', () => {
    for (const ms of [100, 400, 700]) {
      const left = layBurst(words, 1, WIDTH).map((t) => spotAt(t, ms));
      const right = layBurst(words, 2, WIDTH).map((t) => spotAt(t, ms));
      left.forEach((spot, i) => {
        expect(right[i]?.x).toBeCloseTo(spot.x - WIDTH);
        expect(right[i]?.y).toBeCloseTo(spot.y);
      });
    }
  });

  it('starts and ends with every tile fully on the narrowest phone, at any length', () => {
    for (const word of ['velvet', 'harvest', 'dolphins']) {
      const pair = { 1: word, 2: word };
      const half = burstTileSize(pair, WIDTH) / 2;
      for (const seat of [1, 2, null] as const) {
        for (const { start, end } of layBurst(pair, seat, WIDTH)) {
          for (const { x } of [start, end]) {
            const middle = Math.abs(x) < WIDTH / 2 ? 0 : Math.sign(x) * WIDTH;
            expect(Math.abs(x - middle) + half).toBeLessThan(WIDTH / 2);
          }
        }
      }
    }
  });
});
