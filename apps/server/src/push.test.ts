import { describe, expect, it } from 'vitest';
import { applyMove, newGame, type GameState, type Move, type Seat } from '@two-down/game';
import {
  encrypt,
  fromBase64Url,
  newSiteKeys,
  noticeAfter,
  parseSubscriber,
  sendNotice,
  signFor,
  toBase64Url,
  turnNotice,
} from './push';
import type { RoomRecord } from './referee';

// The worked example in RFC 8291, appendix A.
const RFC = {
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  publicKey:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  sealed:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
const ORIGIN = 'https://two-down.test';
const phone = {
  endpoint: 'https://web.push.apple.com/abc',
  p256dh: RFC.p256dh,
  auth: RFC.auth,
  origin: ORIGIN,
};

describe('encrypting a notice', () => {
  it('matches the worked example in the standard', async () => {
    const point = fromBase64Url(RFC.publicKey);
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: toBase64Url(point.slice(1, 33)),
      y: toBase64Url(point.slice(33)),
    };
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const keys = {
      publicKey: await crypto.subtle.importKey('jwk', jwk, curve, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: RFC.privateKey }, curve, true, [
        'deriveBits',
      ]),
    };
    const message = new TextEncoder().encode('When I grow up, I want to be a watermelon');
    const sealed = await encrypt(message, RFC, keys, fromBase64Url(RFC.salt));
    expect(toBase64Url(sealed)).toBe(RFC.sealed);
  });
});

describe('sending a notice', () => {
  const notice = {
    title: 'Sam left you a hint',
    body: 'Your turn.',
    path: '/play/team',
    tag: 'team20261218',
  };
  const answering = (status: number, seen: Request[] = []): typeof fetch =>
    ((url: string, init: RequestInit) => {
      seen.push(new Request(url, init));
      return Promise.resolve(new Response(null, { status }));
    }) as typeof fetch;

  it('sends it encrypted, to be replaced by the game’s next one', async () => {
    const seen: Request[] = [];
    expect(await sendNotice(phone, notice, 'vapid t=x', answering(201, seen))).toBe('sent');
    const headers = seen[0]?.headers;
    expect(headers?.get('content-encoding')).toBe('aes128gcm');
    expect(headers?.get('topic')).toBe('team20261218');
    expect(await seen[0]?.text()).not.toContain('Sam');
  });

  it('knows an unsubscribed browser from a push service having trouble', async () => {
    expect(await sendNotice(phone, notice, '', answering(410))).toBe('gone');
    expect(await sendNotice(phone, notice, '', answering(500))).toBe('failed');
  });

  it('signs so the push service can check it with the public key', async () => {
    const keys = await newSiteKeys();
    const header = await signFor('https://web.push.apple.com', ORIGIN, keys, 1_800_000_000_000);
    const [, token = '', key = ''] = /^vapid t=(.+), k=(.+)$/.exec(header) ?? [];
    const [head = '', claims = '', signature = ''] = token.split('.');
    expect(key).toBe(keys.publicKey);
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(claims)))).toEqual({
      aud: 'https://web.push.apple.com',
      exp: 1_800_043_200,
      sub: ORIGIN,
    });
    const curve = { name: 'ECDSA', namedCurve: 'P-256' };
    const publicKey = await crypto.subtle.importKey('raw', fromBase64Url(key), curve, true, [
      'verify',
    ]);
    const good = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      fromBase64Url(signature),
      new TextEncoder().encode(`${head}.${claims}`),
    );
    expect(good).toBe(true);
  });
});

describe('subscribing', () => {
  const sent = (endpoint: string, auth = RFC.auth) =>
    parseSubscriber({ endpoint, keys: { p256dh: RFC.p256dh, auth } }, ORIGIN);

  it('takes the push services browsers use, and no other address', () => {
    expect(sent(phone.endpoint)).toEqual(phone);
    expect(sent('https://fcm.googleapis.com/fcm/send/abc')).not.toBeNull();
    for (const bad of [
      'https://example.com/abc',
      'https://fcm.googleapis.com.example.com/abc',
      'http://fcm.googleapis.com/abc',
      'https://fcm.googleapis.com:8443/abc',
      'nope',
    ]) {
      expect(sent(bad)).toBeNull();
    }
    expect(sent(phone.endpoint, 'short')).toBeNull();
    expect(parseSubscriber(null, ORIGIN)).toBeNull();
  });
});

describe('what a notice says', () => {
  const start = newGame(
    {
      words: [
        { word: 'dolphin', decoys: 'ears' },
        { word: 'harvest', decoys: 'ounc' },
      ],
    },
    { firstSeat: 1, maxTurns: null },
  );
  const play = (state: GameState, seat: Seat, move: Move) => {
    const result = applyMove(state, seat, move, { isWord: () => true });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  };
  const NAMES = { 1: 'Sam', 2: 'Mike' };

  it('says what happened, then whose turn it is, without a letter from the game', () => {
    const hinted = play(start, 1, { kind: 'hint', word: 'stove' });
    expect(turnNotice(hinted, 2, NAMES)).toEqual({
      title: 'Sam left you a hint',
      body: 'Your turn.',
    });
    expect(turnNotice(hinted, 1, NAMES)).toBeNull();
    expect(turnNotice(start, 2, NAMES)).toBeNull();

    const missed = play(hinted, 2, { kind: 'guess', word: 'harness' });
    expect(turnNotice(missed, 1, NAMES)).toEqual({
      title: 'Mike guessed and missed',
      body: 'Your turn.',
    });
    const solved = play(missed, 1, { kind: 'guess', word: 'dolphin' });
    expect(turnNotice(solved, 2, NAMES)).toEqual({
      title: 'Sam got their word',
      body: 'Your turn.',
    });
    const won = play(solved, 2, { kind: 'guess', word: 'harvest' });
    expect(turnNotice(won, 1, NAMES)).toEqual({
      title: 'Fist bump!',
      body: 'You and Mike solved it in 4.',
    });
  });

  describe('and when it’s sent', () => {
    const room = (state: GameState, extra: Partial<RoomRecord> = {}): RoomRecord => ({
      version: 1,
      teamId: 'team',
      date: '2026-12-18',
      state,
      gaveUp: false,
      ...extra,
    });
    const hinted = play(start, 1, { kind: 'hint', word: 'stove' });

    it('stays quiet while they have the game open', () => {
      expect(noticeAfter(room(hinted), 1, 'move', NAMES, true)).toBeNull();
      expect(noticeAfter(room(hinted), 1, 'reveal', NAMES, true)).toBeNull();
      expect(noticeAfter(room(hinted), 1, 'move', NAMES, false)).toEqual({
        title: 'Sam left you a hint',
        body: 'Your turn.',
      });
    });

    it('tells them of an ask to reveal, but not of the answer', () => {
      expect(noticeAfter(room(hinted, { revealAsk: 2 }), 2, 'reveal', NAMES, false)).toEqual({
        title: 'Mike wants to reveal the words',
        body: 'Agree, or keep playing.',
      });
      expect(noticeAfter(room(hinted), 1, 'keep-playing', NAMES, false)).toBeNull();
      expect(noticeAfter(room(hinted, { gaveUp: true }), 1, 'reveal', NAMES, false)).toBeNull();
    });

    it('never comes from a practice game', () => {
      expect(noticeAfter(room(hinted, { practice: true }), 1, 'move', NAMES, false)).toBeNull();
    });
  });
});
