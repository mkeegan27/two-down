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
  parseSeats,
  practiceSeatCookie,
  practiceSeatsFromRequest,
  seatCookie,
  seatFromRequest,
  seatsFromRequest,
  withSeat,
  withoutSeat,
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
    const cookie = seatCookie([claim], new URL('https://2down.example/'));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    expect(seatCookie([claim], new URL('http://localhost:8787/'))).not.toContain('Secure');
    expect(seatCookie([], new URL('https://2down.example/'))).toContain('Max-Age=0');
  });
});

describe('a phone on several teams', () => {
  const saved = { teamId: newTeamId(), seat: 1 as const, token: newSeatToken() };
  const other = { teamId: newTeamId(), seat: 2 as const, token: newSeatToken() };
  const cookieFor = (seats: (typeof saved | typeof other)[]) =>
    seatCookie(seats, new URL('https://x.test/')).split(';')[0] ?? '';
  const request = (query = '') =>
    new Request(`https://x.test/api/team${query}`, {
      headers: { cookie: cookieFor([saved, other]) },
    });

  it('keeps every seat, saved partner first', () => {
    expect(seatsFromRequest(request())).toEqual([saved, other]);
  });

  it('acts for the team asked for, or the saved partner when none is', () => {
    expect(seatFromRequest(request())).toEqual(saved);
    expect(seatFromRequest(request(`?team=${other.teamId}`))).toEqual(other);
    expect(seatFromRequest(request(`?team=${newTeamId()}`))).toBeNull();
  });

  it('replaces a seat on the same team, adds a new team at the end, and removes one', () => {
    const moved = { ...saved, token: newSeatToken() };
    expect(withSeat([saved, other], moved)).toEqual([moved, other]);
    const third = { teamId: newTeamId(), seat: 1 as const, token: newSeatToken() };
    expect(withSeat([saved, other], third)).toEqual([saved, other, third]);
    expect(withoutSeat([saved, other], saved.teamId)).toEqual([other]);
  });

  it('reads an old one-seat cookie, and drops junk and repeats', () => {
    expect(parseSeats(formatSeat(saved))).toEqual([saved]);
    expect(parseSeats(`junk~${formatSeat(saved)}~${formatSeat({ ...saved, seat: 2 })}`)).toEqual([
      saved,
    ]);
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

describe('practice game seats', () => {
  const seat = () => ({ teamId: newTeamId(), seat: 1 as const, token: newSeatToken() });

  it('live in their own cookie, found by ?team= but never as the default team', () => {
    const daily = seat();
    const practice = seat();
    const cookie = `seat=${formatSeat(daily)}; pseat=${formatSeat(practice)}`;
    const plain = new Request('https://x.test/api/team', { headers: { cookie } });
    expect(seatFromRequest(plain)).toEqual(daily);
    expect(seatsFromRequest(plain)).toEqual([daily]);
    const named = new Request(`https://x.test/api/room?team=${practice.teamId}`, {
      headers: { cookie },
    });
    expect(seatFromRequest(named)).toEqual(practice);
  });

  it('keeps only the newest three', () => {
    const four = [seat(), seat(), seat(), seat()];
    const value = practiceSeatCookie(four, new URL('https://x.test/')).split(';')[0] ?? '';
    const request = new Request('https://x.test/', { headers: { cookie: value } });
    expect(practiceSeatsFromRequest(request)).toEqual(four.slice(1));
  });
});

describe('names and dates from anywhere', () => {
  it('keeps accents, emoji and other alphabets, and never cuts an emoji in half', () => {
    for (const name of ['Zoë', '美咲', '🐸 Frog', '👩‍🚀 Ann']) expect(cleanName(name)).toBe(name);
    expect(cleanName('🐸'.repeat(30))).toBe('🐸'.repeat(20));
  });

  it('drops characters that would flip or hide the text around a name', () => {
    expect(cleanName('Sam\u202Eekim')).toBe('Samekim');
    expect(cleanName('\u200B\u2066')).toBeNull();
    expect(cleanName('\u200D \u200C')).toBeNull();
  });

  it('turns the day over at local midnight, either side of a clock change', () => {
    const day = (iso: string) => todayIn('America/New_York', new Date(iso));
    // Clocks go forward on March 14, 2027 and back on November 7.
    expect([day('2027-03-14T04:59:59Z'), day('2027-03-14T05:00:00Z')]).toEqual([
      '2027-03-13',
      '2027-03-14',
    ]);
    expect([day('2027-03-15T03:59:59Z'), day('2027-03-15T04:00:00Z')]).toEqual([
      '2027-03-14',
      '2027-03-15',
    ]);
    expect([day('2027-11-08T04:59:59Z'), day('2027-11-08T05:00:00Z')]).toEqual([
      '2027-11-07',
      '2027-11-08',
    ]);
  });

  it('reads at most six teams from a cookie, however long it is', () => {
    const seats = Array.from({ length: 9 }, () =>
      formatSeat({ teamId: newTeamId(), seat: 1, token: newSeatToken() }),
    );
    expect(parseSeats(seats.join('~')).map(formatSeat)).toEqual(seats.slice(0, 6));
  });
});
