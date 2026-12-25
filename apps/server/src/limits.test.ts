import { describe, expect, it } from 'vitest';
import { formatSeat, newSeatToken, newTeamId } from '@two-down/pair/server';
import { mayProceed, type LimitEnv } from './limits';

/** A limiter that counts like Cloudflare's: a call passes while the count is under the limit. */
function limiter(limit: number) {
  const counts = new Map<string, number>();
  return {
    counts,
    limit: ({ key, delta = 1 }: RateLimitOptions) => {
      const count = counts.get(key) ?? 0;
      if (count >= limit) return Promise.resolve({ success: false });
      counts.set(key, count + delta);
      return Promise.resolve({ success: true });
    },
  };
}

const setup = () => {
  const live = limiter(10);
  const start = limiter(2);
  const env: LimitEnv = { LIVE_LIMIT: live, START_LIMIT: start, TYPING_LIMIT: limiter(10) };
  return { env, live, start };
};

const request = (path: string, init: RequestInit = {}, address = '203.0.113.7') => {
  const headers = new Headers(init.headers);
  headers.set('cf-connecting-ip', address);
  return new Request(`https://two-down.test${path}`, { ...init, headers });
};

describe('mayProceed', () => {
  it('stops an address that starts team after team, and nobody else', async () => {
    const { env } = setup();
    const start = (address?: string) =>
      mayProceed(request('/api/team', { method: 'POST' }, address), env);
    expect([await start(), await start(), await start()]).toEqual([true, true, false]);
    expect(await start('203.0.113.8')).toBe(true);
    // Signing up sends an email, so it counts too.
    expect(await mayProceed(request('/api/updates', { method: 'POST' }), env)).toBe(false);
    // Reading a team isn't starting one.
    expect(await mayProceed(request('/api/team'), env)).toBe(true);
  });

  it('stops a flood of requests', async () => {
    const { env } = setup();
    for (let i = 0; i < 10; i++) expect(await mayProceed(request('/api/room'), env)).toBe(true);
    expect(await mayProceed(request('/api/room'), env)).toBe(false);
  });

  it('counts each seat a request makes the server look up', async () => {
    const { env, live } = setup();
    const seat = () => formatSeat({ teamId: newTeamId(), seat: 1, token: newSeatToken() });
    const cookie = `seat=${[seat(), seat(), seat()].join('~')}`;
    await mayProceed(request('/api/teams', { headers: { cookie } }), env);
    expect(live.counts.get('203.0.113.7')).toBe(3);
  });

  it('lets someone with twenty partners open the app', async () => {
    const { env, live } = setup();
    const seat = () => formatSeat({ teamId: newTeamId(), seat: 1, token: newSeatToken() });
    const cookie = `seat=${Array.from({ length: 20 }, seat).join('~')}`;
    expect(await mayProceed(request('/api/teams', { headers: { cookie } }), env)).toBe(true);
    expect(live.counts.get('203.0.113.7')).toBe(6);
  });

  it('leaves word checks alone', async () => {
    const { env, live } = setup();
    for (const path of ['/api/health', '/api/words?w=stove']) {
      expect(await mayProceed(request(path), env)).toBe(true);
    }
    expect(live.counts.size).toBe(0);
  });
});
