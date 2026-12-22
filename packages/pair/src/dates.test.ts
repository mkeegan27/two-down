import { describe, expect, it } from 'vitest';
import { addDays, daysBetween } from './dates';

describe('dates', () => {
  it('counts days across a year boundary', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(addDays('2026-12-18', 14)).toBe('2027-01-01');
  });

  it('rejects dates that are not real', () => {
    expect(() => daysBetween('2026-02-30', '2026-03-01')).toThrow(RangeError);
    expect(() => daysBetween('Dec 18', '2026-03-01')).toThrow(RangeError);
  });

  it('knows leap days, and refuses ones that are not', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(() => addDays('2027-02-29', 1)).toThrow(RangeError);
  });
});
