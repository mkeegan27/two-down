import { describe, expect, it } from 'vitest';
import {
  formatSeat,
  newSeatToken,
  newTeamId,
  seatCookie,
  seatsFromRequest,
} from '@two-down/pair/server';
import { practiceSeatCookie, practiceSeatsFromRequest, seatFromRequest } from './practice-seats';

describe('the seat a request acts for', () => {
  const saved = { teamId: newTeamId(), seat: 1 as const, token: newSeatToken() };
  const other = { teamId: newTeamId(), seat: 2 as const, token: newSeatToken() };
  const cookie = seatCookie([saved, other], new URL('https://x.test/')).split(';')[0] ?? '';
  const request = (query = '') =>
    new Request(`https://x.test/api/team${query}`, { headers: { cookie } });

  it('acts for the team asked for, or the saved partner when none is', () => {
    expect(seatFromRequest(request())).toEqual(saved);
    expect(seatFromRequest(request(`?team=${other.teamId}`))).toEqual(other);
    expect(seatFromRequest(request(`?team=${newTeamId()}`))).toBeNull();
  });

  it('is none on a phone with no team', () => {
    expect(seatFromRequest(new Request('https://x.test/'))).toBeNull();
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
