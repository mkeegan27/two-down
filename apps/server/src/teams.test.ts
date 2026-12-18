import { describe, expect, it } from 'vitest';
import { INVITE_TTL_MS } from './auth';
import {
  claimSeat,
  createTeam,
  holdsSeat,
  inviteForPartner,
  names,
  openInvite,
  paired,
  withCode,
} from './teams';

const NOW = 1_000_000;
const team = createTeam({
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
    const claim = { secret: 'secret-1', name: 'Mike', tokenHash: 'hash-2', now: NOW + 1 };
    const claimed = claimSeat(team, claim);
    expect(claimed?.seat).toBe(2);
    expect(claimed && paired(claimed.team)).toBe(true);
    expect(claimed && holdsSeat(claimed.team, 2, 'hash-2')).toBe(true);
    expect(claimed && claimSeat(claimed.team, claim)).toBeNull();

    expect(claimSeat(team, { ...claim, secret: 'secret-x' })).toBeNull();
    expect(claimSeat(team, { ...claim, now: NOW + INVITE_TTL_MS })).toBeNull();
  });

  it('moves a seat to a new phone, signing out the old one', () => {
    const both = claimSeat(team, {
      secret: 'secret-1',
      name: 'Mike',
      tokenHash: 'hash-2',
      now: NOW,
    });
    if (!both) throw new Error('claim failed');
    // Mike's new phone: Sam makes the link.
    const invited = inviteForPartner(both.team, 1, 'secret-2', NOW);
    expect(invited.invite?.seat).toBe(2);
    const moved = claimSeat(invited, {
      secret: 'secret-2',
      name: 'Mike',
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
