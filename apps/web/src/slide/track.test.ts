import { describe, expect, it } from 'vitest';
import { apart, letGo, onReceiver, positionAt, tileSize } from './track';

const screens = { mine: 390, theirs: 430 };

describe('a row crossing between two phones', () => {
  it('starts where it was let go and stops in the middle of the other screen', () => {
    for (const v of [0, 0.4, 1, 4]) {
      const glide = letGo(150, v, screens, 1000);
      expect(positionAt(glide, 1000)).toBe(150);
      expect(positionAt(glide, 5000)).toBe(apart(390, 430));
      expect(onReceiver(positionAt(glide, 5000), screens)).toBe(0);
    }
  });

  it('never turns around on the way, in either direction', () => {
    for (const side of [1, -1]) {
      const glide = letGo(40 * side, 5 * side, screens, 0);
      let last = positionAt(glide, 0) * side;
      for (let t = 10; t <= 1200; t += 10) {
        const s = positionAt(glide, t) * side;
        expect(s).toBeGreaterThanOrEqual(last - 0.001);
        last = s;
      }
    }
  });

  it('comes back if it was barely moved, or flicked back', () => {
    expect(letGo(30, 0, screens, 0).to).toBe(0);
    expect(letGo(150, -1, screens, 0).to).toBe(0);
  });

  it('waits out of sight on the other screen until it’s pushed', () => {
    const half = (tileSize(7, screens) + 6) * 3.5;
    expect(onReceiver(1, screens) + half).toBeLessThan(-430 / 2);
    expect(onReceiver(-1, screens) - half).toBeGreaterThan(430 / 2);
  });

  it('fits the longest hint on the narrower phone', () => {
    expect((tileSize(11, { mine: 430, theirs: 320 }) + 6) * 11 - 6).toBeLessThanOrEqual(320 - 32);
  });
});
