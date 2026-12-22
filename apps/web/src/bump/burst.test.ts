import { describe, expect, it } from 'vitest';
import { burstMs, flightAt, homeSpot, looseSpot, tileSize, TILE_GAP } from './burst';

const screens = { left: 390, right: 320 };

describe('the burst after a fist bump', () => {
  it('takes every tile from the phone that held it to its place in the word', () => {
    for (const from of ['left', 'right'] as const) {
      const to = from === 'left' ? 'right' : 'left';
      for (let i = 0; i < 7; i++) {
        expect(flightAt(i, 7, from, screens, 0)).toEqual(looseSpot(i, 7, from, screens));
        const end = flightAt(i, 7, from, screens, burstMs(7));
        expect(end.x).toBeCloseTo(homeSpot(i, 7, to, screens).x);
        expect(end.y).toBeCloseTo(0);
        expect(end.angle % 360).toBe(0);
      }
    }
  });

  it('is over in under a second and a quarter', () => {
    expect(burstMs(7)).toBeLessThan(1250);
    expect(burstMs(8)).toBeLessThan(1250);
  });

  it('starts and ends with every tile fully on one screen', () => {
    for (const letters of [6, 7, 8]) {
      const half = tileSize(letters, screens) / 2;
      expect((half * 2 + TILE_GAP) * letters).toBeLessThanOrEqual(320);
      for (let i = 0; i < letters; i++) {
        for (const spot of [
          looseSpot(i, letters, 'right', screens),
          homeSpot(i, letters, 'right', screens),
        ]) {
          expect(spot.x - half).toBeGreaterThan(0);
          expect(spot.x + half).toBeLessThan(320);
        }
      }
    }
  });
});
