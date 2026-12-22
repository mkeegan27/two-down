import { afterEach, describe, expect, it } from 'vitest';
import { msUntilMidnight, untilSpoken, untilText } from './daily';

describe('the daily clock', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilMidnight(new Date(2026, 11, 18, 23, 0, 0))).toBe(3_600_000);
    expect(msUntilMidnight(new Date(2026, 11, 31, 23, 59, 0))).toBe(60_000);
  });

  it('reads hours and minutes, rounding up', () => {
    expect(untilText((7 * 60 + 11) * 60_000 + 5_000)).toBe('7h 12m');
    expect(untilText(30_000)).toBe('1m');
    expect(untilText(60 * 60_000)).toBe('1h 0m');
    expect(untilSpoken((7 * 60 + 1) * 60_000)).toBe('7 hours 1 minute');
    expect(untilSpoken(12 * 60_000)).toBe('12 minutes');
  });
});

describe('days that are not 24 hours long', () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it('counts down through a clock change', () => {
    process.env.TZ = 'America/New_York';
    const hour = 3_600_000;
    expect(msUntilMidnight(new Date(2027, 2, 14))).toBe(23 * hour);
    expect(msUntilMidnight(new Date(2027, 10, 7))).toBe(25 * hour);
  });
});
