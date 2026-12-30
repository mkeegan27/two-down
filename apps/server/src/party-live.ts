/**
 * The Worker's hint party routes, a prototype that nothing in the app links to.
 *
 *   POST /api/lab/party              start a party: { name }
 *   GET  /api/lab/party/:code        who's in a party, and whether this phone is
 *   POST /api/lab/party/:code        join it: { name }
 *   POST /api/lab/party/:code/leave  leave it, and delete this player's name
 *   GET  /api/lab/party/:code/room   WebSocket to the party
 *
 * A phone proves which player it is with an httpOnly cookie, one party at a
 * time. Anyone with the code can join, up to eight players.
 */

import {
  cleanName,
  cookieValue,
  decodePart,
  newSeatToken,
  normalizeCode,
  privateCookie,
  randomCode,
  sameOrigin,
  sha256,
} from '@two-down/pair/server';
import { notFound } from './api.ts';
import { answer, error, readBody } from './live.ts';
import type { Env } from './objects.ts';
import { partyArrival } from './party-object.ts';

const PARTY_COOKIE = 'party';
const ROUTE = /^\/api\/lab\/party(?:\/([^/]+)(?:\/(leave|room))?)?$/;
const CLAIM = /^([A-Z]{4})\.(\d{1,6})\.([A-Za-z0-9_-]{43})$/;

/** Handles a party route, or returns null for the other routes to take. */
export async function handleParty(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const matched = ROUTE.exec(url.pathname);
  if (!matched) return null;
  const { method } = request;
  const [, raw, action] = matched;
  if ((method !== 'GET' || action === 'room') && !sameOrigin(request)) {
    return error(403, 'Wrong origin');
  }

  if (raw === undefined) return method === 'POST' ? start(request, env) : notFound();
  const code = normalizeCode(decodePart(raw));
  if (!code) return error(404, 'No such party');
  const party = env.PARTY.getByName(code);
  const claim = await claimOn(request, code);

  if (action === 'room') {
    if (method !== 'GET' || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return error(426, 'Expected a WebSocket');
    }
    const you = claim && (await party.look(claim))?.you;
    return you ? party.fetch(partyArrival(request, you)) : error(401, 'Not in this party');
  }
  if (action === 'leave') {
    if (method !== 'POST') return notFound();
    if (claim) await party.leave(claim.id, claim.tokenHash);
    return answer({ left: true }, 200, { 'set-cookie': privateCookie(PARTY_COOKIE, '', url) });
  }
  if (method === 'GET') {
    const found = await party.look(claim);
    return found
      ? answer({ code, names: found.names, joined: found.you !== null })
      : error(404, 'No such party');
  }
  return method === 'POST' ? join(request, env, code) : notFound();
}

/** Which player this phone says it is in party `code`. */
async function claimOn(
  request: Request,
  code: string,
): Promise<{ id: number; tokenHash: string } | null> {
  const [, on, id, token] = CLAIM.exec(cookieValue(request, PARTY_COOKIE) ?? '') ?? [];
  if (on !== code || !token) return null;
  return { id: Number(id), tokenHash: await sha256(token) };
}

async function start(request: Request, env: Env): Promise<Response> {
  const name = cleanName((await readBody(request))?.name);
  if (!name) return error(400, 'Send { name }');
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    if (await env.PARTY.getByName(code).create()) return enter(request, env, code, name, 201);
  }
  return error(500, 'Couldn’t start a party');
}

async function join(request: Request, env: Env, code: string): Promise<Response> {
  const name = cleanName((await readBody(request))?.name);
  return name ? enter(request, env, code, name) : error(400, 'Send { name }');
}

/** Adds a player to a party, and gives their phone the cookie that says so. */
async function enter(
  request: Request,
  env: Env,
  code: string,
  name: string,
  status = 200,
): Promise<Response> {
  const token = newSeatToken();
  const id = await env.PARTY.getByName(code).join(name, await sha256(token));
  if (id === 'gone') return error(404, 'No such party');
  if (id === 'full') return error(409, 'This party is full');
  return answer({ code }, status, {
    'set-cookie': privateCookie(PARTY_COOKIE, `${code}.${id}.${token}`, new URL(request.url)),
  });
}
