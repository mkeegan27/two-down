import { describe, expect, it } from 'vitest';
import { isAppleTouch } from './push';

const agent = (userAgent: string, maxTouchPoints = 5) =>
  isAppleTouch({ userAgent, maxTouchPoints });

describe('the Home Screen steps', () => {
  it('are for iPhones and iPads', () => {
    expect(agent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/604.1')).toBe(true);
    // An iPad asks for desktop sites, so it says it's a Mac.
    expect(agent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15')).toBe(true);
  });

  it('are never for Android or a computer', () => {
    expect(agent('Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0 Mobile')).toBe(false);
    expect(agent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/143.0', 0)).toBe(false);
    expect(agent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0', 10)).toBe(false);
  });
});
