import { describe, expect, it } from 'vitest';
import {
  cleanName,
  cleanTimeZone,
  formatInvite,
  formatSeat,
  newInviteSecret,
  newSeatToken,
  newTeamId,
  parseInvite,
  parseSeat,
  sameOrigin,
  seatCookie,
  seatFromRequest,
  sha256,
  todayIn,
} from './auth';

describe('seat cookie', () => {
  const claim = { teamId: newTeamId(), seat: 2 as const, token: newSeatToken() };

  it('round-trips a seat claim', () => {
    expect(parseSeat(formatSeat(claim))).toEqual(claim);
    const request = new Request('https://x.test/', {
      headers: { cookie: `theme=dark; seat=${formatSeat(claim)}; other=1` },
    });
    expect(seatFromRequest(request)).toEqual(claim);
  });

  it('refuses malformed claims', () => {
    for (const bad of ['', 'a.b', `${claim.teamId}.3.${claim.token}`, `short.1.${claim.token}`]) {
      expect(parseSeat(bad)).toBeNull();
    }
    expect(seatFromRequest(new Request('https://x.test/'))).toBeNull();
  });

  it('is httpOnly and same-site, and Secure over https', () => {
    const cookie = seatCookie(claim, new URL('https://2down.example/'));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    expect(seatCookie(claim, new URL('http://localhost:8787/'))).not.toContain('Secure');
    expect(seatCookie(null, new URL('https://2down.example/'))).toContain('Max-Age=0');
  });
});

describe('tokens', () => {
  it('makes ids and secrets of the expected shape, all different', () => {
    expect(newTeamId()).toMatch(/^[\w-]{16}$/);
    expect(newInviteSecret()).toMatch(/^[\w-]{16}$/);
    expect(newSeatToken()).toMatch(/^[\w-]{43}$/);
    expect(new Set(Array.from({ length: 50 }, newSeatToken)).size).toBe(50);
  });

  it('hashes to hex', async () => {
    expect(await sha256('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('round-trips an invite code', () => {
    const code = { teamId: newTeamId(), secret: newInviteSecret() };
    expect(parseInvite(formatInvite(code))).toEqual(code);
    expect(parseInvite('nope')).toBeNull();
    expect(parseInvite(`${code.teamId}.${code.secret}.x`)).toBeNull();
  });
});

describe('names and time zones', () => {
  it('tidies names and refuses empty ones', () => {
    expect(cleanName('  Sam  ')).toBe('Sam');
    expect(cleanName('A\u0000B\n  C')).toBe('AB C');
    expect(cleanName('x'.repeat(40))).toHaveLength(20);
    expect(cleanName('   ')).toBeNull();
    expect(cleanName(7)).toBeNull();
  });

  it('keeps real time zones and falls back to UTC', () => {
    expect(cleanTimeZone('America/New_York')).toBe('America/New_York');
    expect(cleanTimeZone('Mars/Olympus')).toBe('UTC');
    expect(cleanTimeZone(undefined)).toBe('UTC');
  });

  it("finds the date in a team's time zone", () => {
    const now = new Date('2026-12-19T03:00:00Z');
    expect(todayIn('UTC', now)).toBe('2026-12-19');
    expect(todayIn('America/Los_Angeles', now)).toBe('2026-12-18');
  });
});

describe('sameOrigin', () => {
  const at = (origin?: string) =>
    new Request('https://2down.example/api/team', origin ? { headers: { origin } } : {});
  it('allows this site and requests with no origin, and refuses others', () => {
    expect(sameOrigin(at('https://2down.example'))).toBe(true);
    expect(sameOrigin(at())).toBe(true);
    expect(sameOrigin(at('https://evil.example'))).toBe(false);
  });
});
