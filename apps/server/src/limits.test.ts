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
    expect(live.counts.get('203.0.113.7')).toBe(20);
  });

  it('counts made-up seats on every route that asks whose phone it is', async () => {
    const seat = () => formatSeat({ teamId: newTeamId(), seat: 1, token: newSeatToken() });
    const seats = `seat=${Array.from({ length: 20 }, seat).join('~')}`;
    for (const [path, method] of [
      ['/api/down-to-one/played', 'POST'],
      ['/api/opening', 'GET'],
      ['/api/puzzle/2026-12-28', 'GET'],
      ['/api/join/some-code', 'GET'],
      ['/api/team', 'POST'],
    ] as const) {
      const { env, live } = setup();
      const cost = async (cookie: string) => {
        live.counts.clear();
        await mayProceed(request(path, { method, headers: { cookie } }), env);
        return live.counts.get('203.0.113.7');
      };
      expect([path, await cost(seats)]).toEqual([path, 21]);
      // With a player already, no seat is looked up.
      expect([path, await cost(`${seats}; player=${newSeatToken()}`)]).toEqual([path, 1]);
    }
  });

  it('counts a page of finished games for more than one', async () => {
    const { env, live } = setup();
    await mayProceed(request('/api/team/games'), env);
    expect(live.counts.get('203.0.113.7')).toBe(8);
  });

  it('leaves word checks alone', async () => {
    const { env, live } = setup();
    for (const path of ['/api/health', '/api/words?w=stove']) {
      expect(await mayProceed(request(path), env)).toBe(true);
    }
    expect(live.counts.size).toBe(0);
  });
});
