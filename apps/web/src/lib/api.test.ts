import { describe, expect, it } from 'vitest';
import { isJoinLink, joinCodeInPath, playLinkTeam, practiceKeyInPath } from './api';

describe('links the app opens from', () => {
  it('reads a join link, with or without a slash on the end', () => {
    expect(joinCodeInPath('/join/team-1.secret_2')).toBe('team-1.secret_2');
    expect(joinCodeInPath('/join/team-1.secret_2/')).toBe('team-1.secret_2');
  });

  it('knows a broken join link is still a join link, so it can say so', () => {
    for (const path of [
      '/join',
      '/join/',
      '/join/half',
      '/join/a.b.c',
      '/join/a.b)',
      '/join/%E0',
    ]) {
      expect(isJoinLink(path), path).toBe(true);
      expect(joinCodeInPath(path), path).toBeNull();
    }
    expect(isJoinLink('/joinery')).toBe(false);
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
