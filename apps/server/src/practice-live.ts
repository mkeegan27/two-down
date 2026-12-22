/**
 * The Worker's practice routes (see practice.ts for how practice works).
 *
 *   GET  /api/practice                  whether this phone is unlocked, and its practice games
 *   POST /api/practice/unlock           unlock this phone: { key }
 *   POST /api/practice/game             start a practice game: { name } (unlocked phones only)
 *
 * And for the site's admin, with `authorization: Bearer <PRACTICE_ADMIN_TOKEN>`:
 *
 *   GET  /api/practice/keys             every key, newest first
 *   POST /api/practice/keys             make a key: { label, hours, phones }
 *   POST /api/practice/keys/:id/revoke  stop a key early
 *   POST /api/practice/keys/:id/lock    stop a key, and lock every phone it unlocked
 *   POST /api/practice/keys/lock-all    stop every key, and lock every phone
 *
 * Without the admin token set, or with a wrong one, the key routes answer
 * 404 like any route that doesn't exist.
 */

import type { TeamInfo } from '@two-down/game';
import {
  cleanName,
  cleanTimeZone,
  cookieValue,
  newInviteSecret,
  newSeatToken,
  newTeamId,
  privateCookie,
  sameOrigin,
  sameString,
  sha256,
  todayIn,
  withSeat,
  type SeatClaim,
} from '@two-down/pair/server';
import { practiceSeatCookie, practiceSeatsFromRequest } from './practice-seats.ts';
import { notFound, PRACTICE_COUNT } from './api.ts';
import { answer, error, readBody, teamInfo } from './live.ts';
import type { Env } from './objects.ts';
import {
  formatKey,
  keyRequest,
  newKey,
  newKeyId,
  newKeySecret,
  newUnlockToken,
  parseKey,
  parseKeyId,
  parseUnlockToken,
  UNLOCK_COOKIE,
} from './practice.ts';
import type { TeamRecord } from './teams.ts';

const practiceObject = (env: Env) => env.PRACTICE.getByName('all');

/** Handles a practice route, or returns null for the other routes to take. */
export async function handlePractice(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname !== '/api/practice' && !pathname.startsWith('/api/practice/')) return null;
  const method = request.method;

  if (pathname.startsWith('/api/practice/keys')) return keys(request, env, now);
  if (method !== 'GET' && !sameOrigin(request)) return error(403, 'Wrong origin');

  if (pathname === '/api/practice' && method === 'GET') return status(request, env, now);
  if (pathname === '/api/practice/unlock' && method === 'POST') return unlock(request, env, now);
  if (pathname === '/api/practice/game' && method === 'POST') return startGame(request, env, now);
  return notFound();
}

/** This phone's unlock token, if it has one that the Practice object knows. */
async function unlockedPhone(request: Request, env: Env): Promise<string | null> {
  const token = parseUnlockToken(cookieValue(request, UNLOCK_COOKIE));
  if (!token) return null;
  const hash = await sha256(token);
  return (await practiceObject(env).isUnlocked(hash)) ? hash : null;
}

/**
 * Whether this phone may start practice games, and the practice games it's
 * in, newest first. A phone with neither cookie never reaches a Durable
 * Object, so this costs nothing for everyone else.
 */
async function status(request: Request, env: Env, now: Date): Promise<Response> {
  const seats = practiceSeatsFromRequest(request);
  const unlocked = (await unlockedPhone(request, env)) !== null;
  const found = await Promise.all(
    seats.map(async (claim) => ({
      claim,
      team: await env.TEAMS.getByName(claim.teamId).forSeat(claim.seat, await sha256(claim.token)),
    })),
  );
  const live = found.filter((f): f is { claim: SeatClaim; team: TeamRecord } => f.team !== null);
  const games: TeamInfo[] = live
    .map(({ claim, team }) => teamInfo(team, claim.seat, now))
    .reverse();
  const headers =
    live.length === seats.length
      ? {}
      : {
          'set-cookie': practiceSeatCookie(
            live.map((f) => f.claim),
            new URL(request.url),
          ),
        };
  return answer({ unlocked, games }, 200, headers);
}

async function unlock(request: Request, env: Env, now: Date): Promise<Response> {
  // Already unlocked: nothing to do, and the key isn't spent again.
  if (await unlockedPhone(request, env)) return answer({ unlocked: true });
  const body = await readBody(request);
  const key = parseKey(body?.key);
  if (!key) return error(410, 'This practice link doesn’t work');
  const token = newUnlockToken();
  const result = await practiceObject(env).unlock(
    key.id,
    await sha256(key.secret),
    await sha256(token),
    now.getTime(),
  );
  if (result !== 'unlocked') return error(410, 'This practice link doesn’t work');
  return answer({ unlocked: true }, 200, {
    'set-cookie': privateCookie(UNLOCK_COOKIE, token, new URL(request.url)),
  });
}

async function startGame(request: Request, env: Env, now: Date): Promise<Response> {
  const phone = await unlockedPhone(request, env);
  if (!phone) return notFound();
  const body = await readBody(request);
  const name = cleanName(body?.name);
  if (!body || !name) return error(400, 'Send { name, timeZone }');
  const puzzle = await practiceObject(env).takePuzzle(phone, PRACTICE_COUNT);
  if (puzzle === null) return notFound();

  const timeZone = cleanTimeZone(body.timeZone);
  const token = newSeatToken();
  const options = {
    name,
    timeZone,
    tokenHash: await sha256(token),
    inviteSecret: newInviteSecret(),
    now: now.getTime(),
    practice: { puzzle, date: todayIn(timeZone, now) },
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newTeamId();
    const stub = env.TEAMS.getByName(id);
    if (!(await stub.create({ id, ...options }))) continue;
    const created = await stub.forSeat(1, options.tokenHash);
    if (!created) break;
    const seats = withSeat(practiceSeatsFromRequest(request), { teamId: id, seat: 1, token });
    return answer(teamInfo(created, 1, now), 201, {
      'set-cookie': practiceSeatCookie(seats, new URL(request.url)),
    });
  }
  return error(500, 'Couldn’t start a practice game');
}

/** Whether the request carries the admin token. False whenever no token is set. */
export async function isAdmin(request: Request, env: Env): Promise<boolean> {
  const expected = env.PRACTICE_ADMIN_TOKEN;
  const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!expected || !given) return false;
  return sameString(await sha256(given), await sha256(expected));
}

async function keys(request: Request, env: Env, now: Date): Promise<Response> {
  if (!(await isAdmin(request, env))) return notFound();
  const { pathname } = new URL(request.url);
  const method = request.method;
  const practice = practiceObject(env);

  if (pathname === '/api/practice/keys' && method === 'GET') {
    return answer(await practice.listKeys(now.getTime()));
  }
  if (pathname === '/api/practice/keys' && method === 'POST') {
    const asked = keyRequest(await readBody(request));
    if (!asked) return error(400, 'Send { label, hours (up to 720), phones (1 to 100) }');
    for (let attempt = 0; attempt < 3; attempt++) {
      const id = newKeyId();
      const secret = newKeySecret();
      const key = newKey({ id, secretHash: await sha256(secret), ...asked, now: now.getTime() });
      if (!(await practice.createKey(key))) continue;
      // The script adds the site's address: behind a custom domain, this request's may differ.
      const path = `/practice?key=${formatKey(id, secret)}`;
      return answer({ id, path, expiresAt: key.expiresAt, maxPhones: key.maxPhones }, 201);
    }
    return error(500, 'Couldn’t make a key');
  }
  if (method !== 'POST') return notFound();
  // Locked phones can't start practice games or see them offered. Games already going can be finished.
  if (pathname === '/api/practice/keys/lock-all') {
    return answer({ locked: await practice.lockPhones(null, now.getTime()) });
  }
  const [, raw, action] = /^\/api\/practice\/keys\/([^/]+)\/(revoke|lock)$/.exec(pathname) ?? [];
  const id = raw === undefined ? null : parseKeyId(raw);
  if (id) {
    const revoked = await practice.revokeKey(id, now.getTime());
    if (!revoked) return error(404, 'No such key');
    if (action === 'revoke') return answer(revoked);
    return answer({ ...revoked, locked: await practice.lockPhones(id, now.getTime()) });
  }
  return notFound();
}
