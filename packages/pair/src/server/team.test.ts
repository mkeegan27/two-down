import { describe, expect, it } from 'vitest';
import { INVITE_TTL_MS } from './seats';
import {
  claimSeat,
  createPair,
  holdsSeat,
  inviteForPartner,
  names,
  inviteExpired,
  openInvite,
  paired,
  withCode,
  withoutPlayer,
  withoutSubscribers,
  withSubscriber,
} from './team';

const NOW = 1_000_000;
const team = createPair({
  id: 'team-id-16-chars',
  name: 'Sam',
  timeZone: 'UTC',
  tokenHash: 'hash-1',
  inviteSecret: 'secret-1',
  now: NOW,
});

describe('teams', () => {
  it('starts with seat 1 taken and a link open for seat 2', () => {
    expect(names(team)).toEqual({ 1: 'Sam', 2: null });
    expect(paired(team)).toBe(false);
    expect(holdsSeat(team, 1, 'hash-1')).toBe(true);
    expect(holdsSeat(team, 1, 'hash-x')).toBe(false);
    expect(holdsSeat(team, 2, 'hash-1')).toBe(false);
    expect(openInvite(team, 'secret-1', NOW)?.seat).toBe(2);
  });

  it('lets the link be used once, before it expires', () => {
    const claim = {
      secret: 'secret-1',
      name: 'Maya',
      tokenHash: 'hash-2',
      now: NOW + 1,
    };
    const claimed = claimSeat(team, claim);
    expect(claimed?.seat).toBe(2);
    expect(claimed && paired(claimed.team)).toBe(true);
    expect(claimed && holdsSeat(claimed.team, 2, 'hash-2')).toBe(true);
    expect(claimed && claimSeat(claimed.team, claim)).toBeNull();

    expect(claimSeat(team, { ...claim, secret: 'secret-x' })).toBeNull();
    expect(claimSeat(team, { ...claim, now: NOW + INVITE_TTL_MS })).toBeNull();
  });

  it('tells a link that got too old from one that was used or replaced', () => {
    const late = NOW + INVITE_TTL_MS;
    expect(inviteExpired(team, 'secret-1', NOW)).toBe(false);
    expect(inviteExpired(team, 'secret-1', late)).toBe(true);
    expect(inviteExpired(team, 'secret-x', late)).toBe(false);
    expect(inviteExpired({ ...team, invite: null }, 'secret-1', late)).toBe(false);
  });

  it('moves a seat to a new phone, signing out the old one', () => {
    const both = claimSeat(team, {
      secret: 'secret-1',
      name: 'Maya',
      tokenHash: 'hash-2',
      now: NOW,
    });
    if (!both) throw new Error('claim failed');
    // Maya's new phone: Sam makes the link.
    const invited = inviteForPartner(both.team, 1, 'secret-2', NOW);
    expect(invited.invite?.seat).toBe(2);
    const moved = claimSeat(invited, {
      secret: 'secret-2',
      name: 'Maya',
      tokenHash: 'hash-3',
      now: NOW,
    });
    expect(moved && holdsSeat(moved.team, 2, 'hash-3')).toBe(true);
    expect(moved && holdsSeat(moved.team, 2, 'hash-2')).toBe(false);
    expect(moved && holdsSeat(moved.team, 1, 'hash-1')).toBe(true);
  });

  it('attaches a short code only to the link it was made for', () => {
    const code = { code: 'BKTR', expiresAt: NOW + 1 };
    expect(withCode(team, 'secret-1', code)?.invite?.code).toEqual(code);
    expect(withCode(team, 'secret-old', code)).toBeNull();
  });
});

describe('notifications', () => {
  const browser = (n: number) => ({
    endpoint: `https://fcm.googleapis.com/${n}`,
    p256dh: 'key',
    auth: 'secret',
    origin: 'https://two-down.test',
  });

  it('keeps a seat’s newest few browsers, each once', () => {
    let next = team;
    for (const n of [1, 2, 3, 4, 5]) next = withSubscriber(next, 1, browser(n));
    expect(next.push?.[1]?.map((s) => s.endpoint.at(-1))).toEqual(['2', '3', '4', '5']);
    expect(withSubscriber(next, 1, browser(3))).toBe(next);
    expect(withSubscriber(next, 1, { ...browser(3), auth: 'new' }).push?.[1]).toHaveLength(4);
    const fewer = withoutSubscribers(next, 1, [browser(2).endpoint]);
    expect(fewer.push?.[1]).toHaveLength(3);
  });

  it('stops for a seat’s old phone when the seat moves, and only for that seat', () => {
    const told = withSubscriber(withSubscriber(team, 1, browser(1)), 2, browser(2));
    const claim = { secret: 'secret-1', name: 'Maya', tokenHash: 'hash-2', now: NOW };
    const moved = claimSeat(told, claim)?.team;
    expect(moved?.push).toEqual({ 1: [browser(1)], 2: [] });
  });
});

describe('a game’s own fields', () => {
  it('stay on the record through every change to the pair', () => {
    const mine = { ...team, board: ['x'] };
    const claim = { secret: 'secret-1', name: 'Maya', tokenHash: 'hash-2', now: NOW };
    const joined = claimSeat(mine, claim)?.team ?? null;
    if (!joined) throw new Error('claim failed');
    const browser = { endpoint: 'https://push.example/1', p256dh: '', auth: '', origin: '' };
    const told = withSubscriber(joined, 1, browser);
    const invited = inviteForPartner(told, 1, 'secret-2', NOW);
    const coded = withCode(invited, 'secret-2', { code: 'BKTR', expiresAt: NOW + 1 });
    for (const next of [joined, told, invited, coded, withoutPlayer(told, 2)]) {
      expect(next?.board).toEqual(['x']);
    }
  });
});
