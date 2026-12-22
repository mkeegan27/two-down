/**
 * Web push: telling a phone that isn't looking that it's your turn. The
 * standards are RFC 8030 (sending), RFC 8291 (encryption) and RFC 8292 (the
 * VAPID signature that says who's sending). It's all Web Crypto, so there's
 * no library.
 *
 * The message is also a valid Declarative Web Push message (Safari 18.4), so
 * an iPhone shows it even if the service worker (`apps/web/public/sw.js`)
 * can't run.
 */

import type { ClientMessage, GameState, Seat, TeamView } from '@two-down/game';
import type { RoomRecord } from './referee.ts';

/** What a browser hands over so it can be sent notifications. */
export interface PushSubscriber {
  endpoint: string;
  /** The browser's public key and shared secret, base64url. */
  p256dh: string;
  auth: string;
  /** The site it subscribed on, for links back to the game. */
  origin: string;
}

/**
 * The words of a notice: what happened, then whose turn it is. Phones add the
 * app's name themselves, so it isn't here.
 */
export interface NoticeText {
  title: string;
  body: string;
}

export interface Notice extends NoticeText {
  /** Where a tap goes, from the site's root. */
  path: string;
  /** Notices about the same game replace each other. */
  tag: string;
}

/**
 * The push services browsers use. Endpoints come from phones, so without this
 * list anyone could have the server send requests to an address they choose.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

const KEY = /^[A-Za-z0-9_-]+$/;

/** Reads the browser's `PushSubscription` JSON, or null if it isn't one we'd send to. */
export function parseSubscriber(body: unknown, origin: string): PushSubscriber | null {
  const sent = body as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown } | null;
  } | null;
  const endpoint = sent?.endpoint;
  const p256dh = sent?.keys?.p256dh;
  const auth = sent?.keys?.auth;
  if (typeof endpoint !== 'string' || !isPushService(endpoint)) return null;
  // An uncompressed P-256 point is 65 bytes, and the secret is 16.
  if (typeof p256dh !== 'string' || !KEY.test(p256dh) || p256dh.length !== 87) return null;
  if (typeof auth !== 'string' || !KEY.test(auth) || auth.length !== 22) return null;
  return { endpoint, p256dh, auth, origin };
}

function isPushService(endpoint: string): boolean {
  if (endpoint.length > 1024 || !URL.canParse(endpoint)) return false;
  const { protocol, hostname, port } = new URL(endpoint);
  return protocol === 'https:' && port === '' && PUSH_HOSTS.some((host) => host.test(hostname));
}

/**
 * What to tell `seat` now that `state` has changed. The voice is plain: what
 * happened, then whose turn it is. It never includes a letter from the game,
 * because a lock screen isn't private.
 */
export function turnNotice(
  state: GameState,
  seat: Seat,
  names: TeamView['names'],
): NoticeText | null {
  const turn = state.turns.at(-1);
  if (!turn || turn.seat === seat) return null;
  const them = names[turn.seat] ?? 'Your partner';
  switch (turn.kind) {
    case 'hint':
      return { title: `${them} left you a hint`, body: 'Your turn.' };
    case 'pass':
      return { title: `${them} passed`, body: 'Your turn.' };
    case 'guess':
      if (!turn.correct) return { title: `${them} guessed and missed`, body: 'Your turn.' };
      return state.turns.some((t) => t.seat === seat && t.kind === 'guess' && t.correct)
        ? { title: 'Fist bump!', body: `You and ${them} solved it in ${state.turns.length}.` }
        : { title: `${them} got their word`, body: 'Your turn.' };
  }
}

/**
 * What to notify the partner of, now that `from` has sent `message` and the
 * room has changed. Null when there's nothing to say: they're looking at the
 * game, it's a practice game, or it's over because they both agreed.
 */
export function noticeAfter(
  room: RoomRecord,
  from: Seat,
  message: ClientMessage['type'],
  names: TeamView['names'],
  partnerLooking: boolean,
): NoticeText | null {
  if (room.practice || room.gaveUp || partnerLooking) return null;
  // Turning down a reveal leaves the turn where it was, and they've heard about that.
  if (message === 'keep-playing') return null;
  if (message === 'reveal') {
    return {
      title: `${names[from] ?? 'Your partner'} wants to reveal the words`,
      body: 'Agree, or keep playing.',
    };
  }
  return turnNotice(room.state, from === 1 ? 2 : 1, names);
}

/** The page a notice about a team's game opens. */
export const gamePath = ({ teamId, date, extra }: Pick<RoomRecord, 'teamId' | 'date' | 'extra'>) =>
  `/play/${teamId}?${extra === undefined ? `day=${date}` : `extra=${extra}`}`;

/** A day: past that, the game has closed. */
const TTL_SECONDS = 24 * 60 * 60;

/** Sends one notice. 'gone' means the browser has unsubscribed, so forget it. */
export async function sendNotice(
  to: PushSubscriber,
  notice: Notice,
  authorization: string,
  send: typeof fetch = fetch,
): Promise<'sent' | 'gone' | 'failed'> {
  const message = JSON.stringify({
    web_push: 8030,
    notification: {
      title: notice.title,
      body: notice.body,
      navigate: new URL(notice.path, to.origin).href,
      tag: notice.tag,
    },
  });
  const response = await send(to.endpoint, {
    method: 'POST',
    headers: {
      authorization,
      'content-type': 'application/notification+json',
      'content-encoding': 'aes128gcm',
      ttl: String(TTL_SECONDS),
      urgency: 'high',
      // A newer notice for the same game replaces one that's still on its way.
      topic: notice.tag,
    },
    body: await encrypt(new TextEncoder().encode(message), to),
  });
  // Nothing needs the answer's body, and an unread one holds the connection.
  await response.body?.cancel();
  if (response.status === 404 || response.status === 410) return 'gone';
  return response.ok ? 'sent' : 'failed';
}

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const utf8 = (text: string) => new TextEncoder().encode(text);

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const P256 = { name: 'ECDH', namedCurve: 'P-256' };

/** A fresh key pair to encrypt one message with. */
export const messageKeys = async () =>
  (await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair;

async function hkdf(
  secret: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  bytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8),
  );
}

/** Encrypts `message` so only that browser can read it (RFC 8291, one aes128gcm record). */
export async function encrypt(
  message: Uint8Array,
  to: Pick<PushSubscriber, 'p256dh' | 'auth'>,
  keys?: CryptoKeyPair,
  salt = crypto.getRandomValues(new Uint8Array(16)),
): Promise<Uint8Array<ArrayBuffer>> {
  const pair = keys ?? (await messageKeys());
  const theirs = fromBase64Url(to.p256dh);
  const ours = new Uint8Array(
    (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer,
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      // Workers' types call this `$public`, but the runtime takes the standard name.
      {
        name: 'ECDH',
        public: await crypto.subtle.importKey('raw', theirs, P256, false, []),
      } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      pair.privateKey,
      256,
    ),
  );
  const secret = await hkdf(
    shared,
    fromBase64Url(to.auth),
    join(utf8('WebPush: info\0'), theirs, ours),
    32,
  );
  const aes = await hkdf(secret, salt, join(utf8('Content-Encoding: aes128gcm\0')), 16);
  const nonce = await hkdf(secret, salt, join(utf8('Content-Encoding: nonce\0')), 12);
  const key = await crypto.subtle.importKey('raw', aes, 'AES-GCM', false, ['encrypt']);
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    // 2 marks the last record.
    join(message, new Uint8Array([2])),
  );
  // The header: salt, record size (4096), and our public key with its length.
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(sealed));
}

const SIGNING = { name: 'ECDSA', namedCurve: 'P-256' };

/** The key pair that identifies this site to push services. */
export interface SiteKeys {
  /** The public key as browsers want it, base64url. */
  publicKey: string;
  privateKey: JsonWebKey;
}

export async function newSiteKeys(): Promise<SiteKeys> {
  const pair = (await crypto.subtle.generateKey(SIGNING, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer;
  return {
    publicKey: toBase64Url(new Uint8Array(raw)),
    privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey,
  };
}

/** How long a signature works. Push services refuse more than 24 hours. */
export const SIGNATURE_MS = 12 * 60 * 60 * 1000;

/** The Authorization header for one push service. `site` is who to contact about us. */
export async function signFor(
  service: string,
  site: string,
  keys: SiteKeys,
  now: number,
): Promise<string> {
  const part = (value: unknown) => toBase64Url(utf8(JSON.stringify(value)));
  const claims = { aud: service, exp: Math.floor((now + SIGNATURE_MS) / 1000), sub: site };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, SIGNING, false, ['sign']);
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    utf8(unsigned),
  );
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}
