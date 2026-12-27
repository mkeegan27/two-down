import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPush } from './api';
import { forgetPushSent, isAppleTouch, syncPush } from './push';

vi.mock('./api', () => ({ fetchPushKey: vi.fn(), startPush: vi.fn(), stopPush: vi.fn() }));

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

describe('telling the server where to notify this browser', () => {
  let endpoint = '';
  const told = () => vi.mocked(startPush).mock.calls.length;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-07-01T08:00:00') });
    vi.mocked(startPush).mockReset();
    endpoint = 'https://push.example/one';
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    const pushManager = {
      getSubscription: () => Promise.resolve({ toJSON: () => ({ endpoint }) }),
    };
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143.0',
      maxTouchPoints: 5,
      serviceWorker: { getRegistration: () => Promise.resolve({ pushManager }) },
    });
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('window', { PushManager: {}, Notification: {} });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is once a day, however often the app opens', async () => {
    await syncPush('a b');
    await syncPush('a b');
    // The same teams, with another one saved first.
    await syncPush('b a');
    expect(told()).toBe(1);

    vi.setSystemTime(new Date('2026-07-02T08:00:00'));
    await syncPush('a b');
    expect(told()).toBe(2);
  });

  it('is again as soon as the teams or the subscription change', async () => {
    await syncPush('a');
    await syncPush('a b');
    expect(told()).toBe(2);
    endpoint = 'https://push.example/two';
    await syncPush('a b');
    expect(told()).toBe(3);
    forgetPushSent();
    await syncPush('a b');
    expect(told()).toBe(4);
  });

  it('is tried again if the server didn’t hear', async () => {
    vi.mocked(startPush).mockRejectedValueOnce(new Error('offline'));
    await syncPush('a');
    await syncPush('a');
    await syncPush('a');
    expect(told()).toBe(2);
  });
});
