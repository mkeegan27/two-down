import { describe, expect, it } from 'vitest';
import { fullIn, isJoinLink, joinCodeInPath, playLinkTeam, practiceKeyInPath } from './api';

describe('links the app opens from', () => {
  it('reads a join link, with or without a slash on the end', () => {
    expect(joinCodeInPath('/join/team-1.secret_2')).toBe('team-1.secret_2');
    expect(joinCodeInPath('/join/team-1.secret_2/')).toBe('team-1.secret_2');
    expect(joinCodeInPath('/hint/team-1.secret_2')).toBe('team-1.secret_2');
  });

  it('reads a join link pasted with its message on the end', () => {
    const code = 'AAAAbbbb-1234_xy.CCCCdddd-5678_zw';
    for (const message of [
      '%20I%20left%20you%20a%20hint%20in%202%20Down.%20Your%20turn.%20%F0%9F%9F%A7',
      '%0AI%20left%20you%20a%20hint',
      'I%20left%20you%20a%20hint',
      '%20Sam/Maya%20wants%20to%20play',
    ]) {
      expect(joinCodeInPath(`/join/${code}${message}`), message).toBe(code);
      expect(joinCodeInPath(`/hint/${code}${message}`), message).toBe(code);
    }
  });

  it('knows a broken join link is still a join link, so it can say so', () => {
    for (const path of [
      '/join',
      '/join/',
      '/join/half',
      '/join/a.b.c',
      '/join/a.b)',
      '/join/%E0',
      '/hint',
      '/hint/half',
    ]) {
      expect(isJoinLink(path), path).toBe(true);
      expect(joinCodeInPath(path), path).toBeNull();
    }
    expect(isJoinLink('/joinery')).toBe(false);
    expect(isJoinLink('/hints')).toBe(false);
  });

  it('reads a play link, and a bare one as the saved partner', () => {
    expect(playLinkTeam('/play/team-1')).toBe('team-1');
    expect(playLinkTeam('/play/team-1/')).toBe('team-1');
    expect(playLinkTeam('/play')).toBe('');
    expect(playLinkTeam('/play/a/b')).toBeNull();
    expect(playLinkTeam('/player')).toBeNull();
  });

  it('reads a practice link even when its key is missing', () => {
    const at = (pathname: string, search = '') => practiceKeyInPath({ pathname, search });
    expect(at('/practice', '?key=abc.def')).toBe('abc.def');
    expect(at('/practice/')).toBe('');
    expect(at('/')).toBeNull();
  });
});

describe('an answer that says 2 Down is full', () => {
  it('reads Cloudflare’s own error 1027, as JSON or a page', () => {
    const json = '{"title":"Error 1027: Worker exceeded free tier limit","status":429}';
    expect(fullIn(429, json)).toBe('today');
    expect(fullIn(429, '<title>Error 1027</title>')).toBe('today');
  });

  it('reads the server’s, and leaves other failures alone', () => {
    expect(fullIn(503, '{"error":"2 Down is full","full":"today"}')).toBe('today');
    expect(fullIn(503, '{"error":"2 Down is full","full":"later"}')).toBe('later');
    expect(fullIn(503, 'Service unavailable')).toBeNull();
    expect(fullIn(429, '{"error":"Too many requests. Wait a minute."}')).toBeNull();
    expect(fullIn(500, '{"error":"Something went wrong"}')).toBeNull();
  });
});
