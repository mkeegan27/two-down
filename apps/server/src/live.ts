/**
 * The Worker's two-phone routes: starting a team, joining one by link, and
 * opening today's game room.
 *
 *   GET  /api/teams         every team this phone has a seat on, saved partner first
 *   POST /api/teams/code    a six-letter code that puts this phone's teams in its
 *                           Home Screen app too, which has cookies of its own
 *   POST /api/teams/bring   from the app: add the teams a code stands for: { code }
 *   GET  /api/team          one team this phone has a seat on (401 if none)
 *   POST /api/team          start a team: { name, timeZone }, and maybe the first
 *                           hint to send with the invite: { hint: { date, word } }
 *   POST /api/team/invite   a fresh join link for the partner's seat
 *   POST /api/team/leave    leave the team, and delete what it knows about this player
 *   POST /api/team/code     a fresh four-letter code for the open link
 *   GET  /api/team/stats    lifetime stats for the pair and each player
 *   GET  /api/team/today    this phone's view of today's game, for the start screen,
 *                           and of yesterday's if it can still be finished
 *   GET  /api/code/:code    the join link a four-letter code stands for
 *   GET  /api/join/:code    who a join link is from
 *   GET  /api/join/:code/turn            the friend's tiles, before they join
 *   GET  /api/join/:code/turn?hint=hold  the same with their hint played, or why not
 *   POST /api/join          take the seat: { code, name }
 *   POST /api/team/extra    start an extra game, or find the one that's going
 *   GET  /api/room          WebSocket to today's game room (?date= to resume last night's)
 *
 * A phone proves its seats with the httpOnly cookie. It can hold a seat on a
 * few teams: the routes act for the team named in `?team=<id>`, or the
 * phone's first team (its saved partner) when none is named. Every route that
 * changes something also checks the request came from this site.
 */

import { addDays, viewFor, type Seat, type TeamInfo } from '@two-down/game';
import {
  APP_CODE_LENGTH,
  cleanName,
  cleanTimeZone,
  decodePart,
  formatInvite,
  MAX_SEATS,
  names,
  newInviteSecret,
  newSeatToken,
  newTeamId,
  normalizeCode,
  paired,
  parseInvite,
  requestKey,
  sameOrigin,
  type SeatClaim,
  seatCookie,
  seatsFromRequest,
  sha256,
  todayIn,
  withoutSeat,
  withSeat,
} from '@two-down/pair/server';
import { practiceSeatCookie, practiceSeatsFromRequest, seatFromRequest } from './practice-seats.ts';
import { EXTRA_COUNT, json, notFound, puzzleOn } from './api.ts';
import { arrivalRequest, type Env } from './objects.ts';
import { answerHint, mayOpen, openingOf, openWithHint } from './opening.ts';
import { extraRoomName, roomDateFor, roomName, unfinished, type RoomRecord } from './referee.ts';
import { extrasLeft, openExtra, roomDay, waitingHint, type TeamRecord } from './teams.ts';

/** No team route answer should ever be cached: they're about one phone. */
const PRIVATE = { 'cache-control': 'private, no-store' };
const MAX_BODY_BYTES = 1024;
const LINK_GONE = 'This link has expired or was already used';

export const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  json(body, { status, headers: { ...PRIVATE, ...headers } });
export const error = (status: number, message: string) => answer({ error: message }, status);

/** Handles a two-phone route, or returns null for the stateless routes to take. */
export async function handleLive(
  request: Request,
  env: Env,
  now: Date = new Date(),
): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  const isLive =
    pathname === '/api/teams' ||
    pathname.startsWith('/api/teams/') ||
    pathname === '/api/team' ||
    pathname.startsWith('/api/team/') ||
    pathname === '/api/join' ||
    pathname.startsWith('/api/join/') ||
    pathname.startsWith('/api/code/') ||
    pathname === '/api/room';
  if (!isLive) return null;

  if (method !== 'GET' && !sameOrigin(request)) return error(403, 'Wrong origin');

  if (pathname === '/api/teams' && method === 'GET') return getTeams(request, env, now);
  if (pathname === '/api/teams/code' && method === 'POST') return appCode(request, env, now);
  if (pathname === '/api/teams/bring' && method === 'POST') return bringTeams(request, env, now);
  if (pathname === '/api/team' && method === 'GET') return getTeam(request, env, now);
  if (pathname === '/api/team' && method === 'POST') return startTeam(request, env, now);
  if (pathname === '/api/team/invite' && method === 'POST') return invite(request, env, now);
  if (pathname === '/api/team/code' && method === 'POST') return shortCode(request, env, now);
  if (pathname === '/api/team/stats' && method === 'GET') return stats(request, env, now);
  if (pathname === '/api/team/extra' && method === 'POST') return extraGame(request, env, now);
  if (pathname === '/api/team/today' && method === 'GET') return todayGame(request, env, now);
  const short = /^\/api\/code\/([^/]+)$/.exec(pathname)?.[1];
  if (short !== undefined && method === 'GET') return lookUpCode(request, short, env, now);
  if (pathname === '/api/team/leave' && method === 'POST') {
    // Forgets one team's seat; the phone stays on any others.
    const leaving = seatFromRequest(request);
    const practice = practiceSeatsFromRequest(request);
    // Leaving before anyone joined deletes the team, and its invite with it.
    if (leaving) {
      await env.TEAMS.getByName(leaving.teamId).left(leaving.seat, await sha256(leaving.token));
    }
    if (leaving && practice.some((s) => s.teamId === leaving.teamId)) {
      return new Response(null, {
        status: 204,
        headers: {
          ...PRIVATE,
          'set-cookie': practiceSeatCookie(withoutSeat(practice, leaving.teamId), url),
        },
      });
    }
    const seats = seatsFromRequest(request);
    const left = leaving ? withoutSeat(seats, leaving.teamId) : seats;
    return new Response(null, {
      status: 204,
      headers: { ...PRIVATE, 'set-cookie': seatCookie(left, url) },
    });
  }
  const code = /^\/api\/join\/([^/]+)$/.exec(pathname)?.[1];
  if (code !== undefined && method === 'GET') return peek(request, code, env, now);
  const trying = /^\/api\/join\/([^/]+)\/turn$/.exec(pathname)?.[1];
  if (trying !== undefined && method === 'GET') return tryTurn(request, trying, env, now);
  if (pathname === '/api/join' && method === 'POST') return join(request, env, now);
  if (pathname === '/api/room' && method === 'GET') return room(request, env, now);

  return notFound();
}

/** The team a request's cookie holds a seat on, checked against the stored hash. */
export async function seated(
  request: Request,
  env: Env,
): Promise<{ claim: SeatClaim; team: TeamRecord } | null> {
  const claim = seatFromRequest(request);
  if (!claim) return null;
  const team = await env.TEAMS.getByName(claim.teamId).forSeat(
    claim.seat,
    await sha256(claim.token),
  );
  return team ? { claim, team } : null;
}

export function teamInfo(team: TeamRecord, seat: Seat, now: Date): TeamInfo {
  const calendarDay = todayIn(team.timeZone, now);
  const today = roomDay(team, calendarDay);
  const hint = waitingHint(team, calendarDay)?.hint;
  const { invite } = team;
  // Show a link only to the one who'd send it, and only while it works.
  const open = invite && invite.seat !== seat && invite.expiresAt > now.getTime();
  const code = open && invite.code && invite.code.expiresAt > now.getTime() ? invite.code : null;
  return {
    id: team.id,
    seat,
    names: names(team),
    today,
    hasPuzzle: team.practice !== undefined || puzzleOn(today) !== undefined,
    invite: open ? formatInvite({ teamId: team.id, secret: invite.secret }) : null,
    shortCode: code,
    ...(team.practice && { practice: true as const }),
    ...(hint && { hint }),
    ...(team.opening && today !== calendarDay && { late: true as const }),
    ...(EXTRA_COUNT > 0 &&
      paired(team) &&
      !team.practice && { extra: { open: openExtra(team), left: extrasLeft(team) } }),
  };
}

export async function readBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES,
): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function getTeam(request: Request, env: Env, now: Date): Promise<Response> {
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  return answer(teamInfo(found.team, found.claim.seat, now));
}

/** The seats in this phone's cookie that still work, with their teams. */
async function liveSeats(
  request: Request,
  env: Env,
): Promise<{ claim: SeatClaim; team: TeamRecord }[]> {
  const found = await Promise.all(
    seatsFromRequest(request).map(async (claim) => ({
      claim,
      team: await env.TEAMS.getByName(claim.teamId).forSeat(claim.seat, await sha256(claim.token)),
    })),
  );
  return found.filter((f): f is { claim: SeatClaim; team: TeamRecord } => f.team !== null);
}

/**
 * Every team this phone is on, saved partner first. A seat that no longer
 * works (moved to another phone, say) is dropped from the cookie.
 */
async function getTeams(request: Request, env: Env, now: Date): Promise<Response> {
  const live = await liveSeats(request, env);
  const headers =
    live.length === seatsFromRequest(request).length
      ? {}
      : {
          'set-cookie': seatCookie(
            live.map((f) => f.claim),
            new URL(request.url),
          ),
        };
  return answer(
    live.map(({ claim, team }) => teamInfo(team, claim.seat, now)),
    200,
    headers,
  );
}

/** A code that puts this phone's teams in its Home Screen app too. */
async function appCode(request: Request, env: Env, now: Date): Promise<Response> {
  const live = await liveSeats(request, env);
  if (live.length === 0) return error(401, 'No team on this phone');
  const held = await Promise.all(
    live.map(async ({ claim: { teamId, seat, token } }) => ({
      teamId,
      seat,
      tokenHash: await sha256(token),
    })),
  );
  return answer(await env.CODES.getByName('all').issueForApp(held, now.getTime()), 201);
}

/**
 * Adds the teams behind an app code to the ones already here. Each gets a
 * token of its own, so the browser the code came from keeps its seats. A team
 * that's here already is left alone.
 */
async function bringTeams(request: Request, env: Env, now: Date): Promise<Response> {
  const body = await readBody(request);
  const code = normalizeCode(typeof body?.code === 'string' ? body.code : '', APP_CODE_LENGTH);
  if (!code) return error(404, 'No such code');
  const codes = env.CODES.getByName('all');
  const offered = await codes.resolveForApp(code, requestKey(request), now.getTime());
  if (offered === 'wait') return error(429, 'Too many tries. Wait a few minutes.');
  if (offered === 'unknown') return error(404, 'No such code');

  const live = await liveSeats(request, env);
  const missing = offered.filter((o) => !live.some((l) => l.claim.teamId === o.teamId));
  // Checked before the code is used up, so it still works after leaving a team.
  if (live.length + missing.length > MAX_SEATS) {
    return error(409, 'This phone is on too many teams');
  }
  if (!(await codes.useForApp(code))) return error(404, 'No such code');

  const brought = await Promise.all(
    missing.map(async ({ teamId, seat, tokenHash }) => {
      const token = newSeatToken();
      const held = await env.TEAMS.getByName(teamId).alsoHold(seat, tokenHash, await sha256(token));
      return held ? { teamId, seat, token } : null;
    }),
  );
  const added = brought.filter((claim) => claim !== null);
  const seats = [...live.map((l) => l.claim), ...added];
  await shareSeen(seats, env);
  const teams = await Promise.all(
    seats.map(async ({ teamId, seat, token }) => {
      const team = await env.TEAMS.getByName(teamId).forSeat(seat, await sha256(token));
      return team && teamInfo(team, seat, now);
    }),
  );
  return answer(
    { teams: teams.filter((t) => t !== null), added: added.map((claim) => claim.teamId) },
    200,
    { 'set-cookie': seatCookie(seats, new URL(request.url)) },
  );
}

async function stats(request: Request, env: Env, now: Date): Promise<Response> {
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  // Practice games are kept out of stats.
  if (found.team.practice) return error(404, 'No stats for a practice game');
  const today = todayIn(found.team.timeZone, now);
  const result = await env.TEAMS.getByName(found.team.id).stats(today);
  if (!result) return error(401, 'No team on this phone');
  return answer(result);
}

/**
 * Today's game as this phone sees it, without joining the room: the start
 * screen shows your word so far and whose turn it is. Null until either of
 * you opens today's game. Same view the room would send, so nothing extra leaks.
 */
async function todayGame(request: Request, env: Env, now: Date): Promise<Response> {
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  const { team, claim } = found;
  const calendarDay = todayIn(team.timeZone, now);
  const date = roomDay(team, calendarDay);
  const lastNight = addDays(calendarDay, -1);
  const peekAt = (day: string) => env.ROOMS.getByName(roomName(team.id, day)).peek(claim.seat);
  const n = openExtra(team);
  const [view, extra, before] = await Promise.all([
    peekAt(date),
    n === null ? null : env.ROOMS.getByName(extraRoomName(team.id, n)).peek(claim.seat),
    // A practice game, or a hint opened late, already keeps its own day.
    date === calendarDay && paired(team) ? peekAt(lastNight) : null,
  ]);
  return answer({
    date,
    view,
    yesterday: unfinished(before) ? { date: lastNight, view: before } : null,
    extra,
  });
}

/**
 * Starts an extra game for the pair, on a puzzle neither has been given with
 * anyone, or finds the one that's going. Both phones open it from here.
 */
async function extraGame(request: Request, env: Env, now: Date): Promise<Response> {
  const claim = seatFromRequest(request);
  if (!claim) return error(401, 'No team on this phone');
  const tokenHash = await sha256(claim.token);
  const stub = env.TEAMS.getByName(claim.teamId);
  const found = await stub.forSeat(claim.seat, tokenHash);
  if (!found) return error(401, 'No team on this phone');
  const seats = seatsFromRequest(request);
  const team = await stub.startExtra(claim.seat, tokenHash, await seenExtras(seats, env), {
    date: todayIn(found.timeZone, now),
    size: EXTRA_COUNT,
  });
  if (!team) return error(409, 'No extra games left');
  await shareSeen(seats, env);
  return answer(teamInfo(team, claim.seat, now));
}

/** Every extra puzzle this phone's player has been given, on any of its teams. */
async function seenExtras(seats: readonly SeatClaim[], env: Env): Promise<number[]> {
  const lists = await Promise.all(
    seats.map(async ({ teamId, seat, token }) => {
      const team = await env.TEAMS.getByName(teamId).forSeat(seat, await sha256(token));
      return team?.seen?.[seat] ?? [];
    }),
  );
  return [...new Set(lists.flat())];
}

/**
 * Tells each of this phone's teams about the extra puzzles its player has been
 * given on the others, so a partner who starts a game there won't pick one.
 */
async function shareSeen(seats: readonly SeatClaim[], env: Env): Promise<void> {
  if (seats.length < 2) return;
  const seen = await seenExtras(seats, env);
  if (seen.length === 0) return;
  await Promise.all(
    seats.map(async ({ teamId, seat, token }) =>
      env.TEAMS.getByName(teamId).sawExtras(seat, await sha256(token), seen),
    ),
  );
}

async function startTeam(request: Request, env: Env, now: Date): Promise<Response> {
  const body = await readBody(request);
  const name = cleanName(body?.name);
  if (!body || !name) return error(400, 'Send { name, timeZone }');
  const seats = seatsFromRequest(request);
  if (seats.length >= MAX_SEATS) return error(409, 'This phone is on too many teams');

  const timeZone = cleanTimeZone(body.timeZone);
  const sent = body.hint as { date?: unknown; word?: unknown } | null | undefined;
  let opened: RoomRecord | null = null;
  if (sent) {
    if (!mayOpen(sent.date, todayIn(timeZone, now))) return error(410, 'That puzzle is over');
    const outcome = openWithHint('', sent.date, sent.word);
    if (outcome?.kind !== 'changed') return error(400, 'That hint can’t be played');
    opened = outcome.room;
  }
  const opening = opened && openingOf(opened);

  const token = newSeatToken();
  const options = {
    name,
    timeZone,
    ...(opening && { opening }),
    tokenHash: await sha256(token),
    inviteSecret: newInviteSecret(),
    now: now.getTime(),
  };
  // 96 random bits won't collide, but a taken id is refused rather than overwritten.
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newTeamId();
    const stub = env.TEAMS.getByName(id);
    if (!(await stub.create({ id, ...options }))) continue;
    const created = await stub.forSeat(1, options.tokenHash);
    if (!created) break;
    if (opened) {
      await env.ROOMS.getByName(roomName(id, opened.date)).open(
        { ...opened, teamId: id },
        names(created),
      );
    }
    const team = await withShortCode(env, created, now);
    const nextSeats = withSeat(seats, { teamId: id, seat: 1, token });
    await shareSeen(nextSeats, env);
    return answer(teamInfo(team, 1, now), 201, {
      'set-cookie': seatCookie(nextSeats, new URL(request.url)),
    });
  }
  return error(500, 'Couldn’t start a team');
}

async function invite(request: Request, env: Env, now: Date): Promise<Response> {
  const claim = seatFromRequest(request);
  if (!claim) return error(401, 'No team on this phone');
  const team = await env.TEAMS.getByName(claim.teamId).invite(
    claim.seat,
    await sha256(claim.token),
    newInviteSecret(),
    now.getTime(),
  );
  if (!team) return error(401, 'No team on this phone');
  return answer(teamInfo(await withShortCode(env, team, now), claim.seat, now));
}

/** Gives the team's open link a fresh short code. Returns the team as it stands. */
async function withShortCode(env: Env, team: TeamRecord, now: Date): Promise<TeamRecord> {
  const { invite } = team;
  if (!invite || invite.expiresAt <= now.getTime()) return team;
  const code = await env.CODES.getByName('all').issue(
    { teamId: team.id, secret: invite.secret },
    now.getTime(),
  );
  return (await env.TEAMS.getByName(team.id).attachCode(invite.secret, code)) ?? team;
}

/** A fresh short code for the open link, making a new link first if there isn't one. */
async function shortCode(request: Request, env: Env, now: Date): Promise<Response> {
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  let { team } = found;
  const { claim } = found;
  const { invite } = team;
  const open = invite && invite.seat !== claim.seat && invite.expiresAt > now.getTime();
  if (!open) {
    const fresh = await env.TEAMS.getByName(claim.teamId).invite(
      claim.seat,
      await sha256(claim.token),
      newInviteSecret(),
      now.getTime(),
    );
    if (!fresh) return error(401, 'No team on this phone');
    team = fresh;
  }
  return answer(teamInfo(await withShortCode(env, team, now), claim.seat, now));
}

async function lookUpCode(request: Request, raw: string, env: Env, now: Date): Promise<Response> {
  const code = normalizeCode(decodePart(raw));
  if (!code) return error(404, 'No such code');
  const found = await env.CODES.getByName('all').resolve(code, requestKey(request), now.getTime());
  if (found === 'wait') return error(429, 'Too many tries. Wait a few minutes.');
  if (found === 'unknown') return error(404, 'No such code');
  return answer({ invite: formatInvite(found) });
}

/**
 * Whether the phone opening an invite is the one that sent it: it holds the
 * team's other seat. Taking the invited seat too would lose it the one it has.
 */
async function isOwnInvite(
  request: Request,
  env: Env,
  { team, seat }: { team: TeamRecord; seat: Seat },
): Promise<boolean> {
  const seats = team.practice ? practiceSeatsFromRequest(request) : seatsFromRequest(request);
  const held = seats.find((s) => s.teamId === team.id);
  if (!held || held.seat === seat) return false;
  return (await env.TEAMS.getByName(team.id).forSeat(held.seat, await sha256(held.token))) !== null;
}

async function peek(request: Request, code: string, env: Env, now: Date): Promise<Response> {
  const parsed = parseInvite(decodePart(code));
  if (!parsed) return error(404, 'No such link');
  const stub = env.TEAMS.getByName(parsed.teamId);
  const found = await stub.peek(parsed.secret, now.getTime());
  if (!found) {
    const from = await stub.expiredFrom(parsed.secret, now.getTime());
    return answer({ error: LINK_GONE, ...(from && { from }) }, 410);
  }
  const { team, seat } = found;
  const other = seat === 1 ? 2 : 1;
  const opening = waitingHint(team, todayIn(team.timeZone, now));
  return answer({
    from: team.seats[other]?.name ?? null,
    // A seat moving to a new phone keeps its name.
    name: team.seats[seat]?.name ?? null,
    ...(team.practice && { practice: true }),
    ...((await isOwnInvite(request, env, found)) && { own: true }),
    ...(opening && { hint: opening.hint, length: opening.length }),
  });
}

/**
 * An invited friend's first turn, before they take the seat: their view of the
 * game the hint opened, and whether a hint of their own can be played. Nothing
 * is stored. Like the game room, it never sends them their own word.
 */
async function tryTurn(request: Request, code: string, env: Env, now: Date): Promise<Response> {
  const parsed = parseInvite(decodePart(code));
  if (!parsed) return error(404, 'No such link');
  const found = await env.TEAMS.getByName(parsed.teamId).peek(parsed.secret, now.getTime());
  if (!found) return error(410, LINK_GONE);
  // Their partner's word is in this view, so whoever sent the link can't look.
  if (await isOwnInvite(request, env, found)) return error(403, 'This is your own invite');
  const opening = waitingHint(found.team, todayIn(found.team.timeZone, now));
  if (!opening) return error(404, 'No hint in this link');
  const outcome = answerHint(opening, new URL(request.url).searchParams.get('hint'));
  if (!outcome) return error(400, 'Send a word');
  if (outcome.kind === 'refused') {
    const { reason, detail } = outcome.reply;
    return answer({ refused: reason, detail });
  }
  return answer({ date: opening.date, view: viewFor(outcome.room.state, found.seat) });
}

async function join(request: Request, env: Env, now: Date): Promise<Response> {
  const body = await readBody(request);
  const parsed = parseInvite(typeof body?.code === 'string' ? body.code : undefined);
  const name = cleanName(body?.name);
  if (!parsed || !name) return error(400, 'Send { code, name }');
  // Joining adds a team to the phone; it never takes it off another.
  const stub = env.TEAMS.getByName(parsed.teamId);
  const invited = await stub.peek(parsed.secret, now.getTime());
  if (!invited) return error(410, LINK_GONE);
  if (await isOwnInvite(request, env, invited)) return error(403, 'This is your own invite');
  const practice = invited.team.practice !== undefined;
  const seats = practice ? practiceSeatsFromRequest(request) : seatsFromRequest(request);
  const rejoining = seats.some((s) => s.teamId === parsed.teamId);
  // A practice game seat never counts against the daily teams; the oldest one just drops off.
  if (!practice && !rejoining && seats.length >= MAX_SEATS) {
    return error(409, 'This phone is on too many teams');
  }

  const token = newSeatToken();
  const claimed = await stub.claim({
    secret: parsed.secret,
    name,
    tokenHash: await sha256(token),
    now: now.getTime(),
    today: todayIn(invited.team.timeZone, now),
  });
  if (!claimed) return error(410, LINK_GONE);

  const { team, seat } = claimed;
  if (invited.team.seats[seat]) await signOutOldPhone(env, team, seat, now);
  // Tell today's room, so a partner waiting on the invite screen sees the join.
  const today = roomDay(team, todayIn(team.timeZone, now));
  await env.ROOMS.getByName(roomName(team.id, today)).refresh(names(team));

  const nextSeats = withSeat(seats, { teamId: team.id, seat, token });
  if (!practice) await shareSeen(nextSeats, env);
  const url = new URL(request.url);
  return answer(teamInfo(team, seat, now), 200, {
    'set-cookie': practice ? practiceSeatCookie(nextSeats, url) : seatCookie(nextSeats, url),
  });
}

/** Cuts off the phone that held `seat` until now, in any room it may still have open. */
async function signOutOldPhone(env: Env, team: TeamRecord, seat: Seat, now: Date): Promise<void> {
  const today = todayIn(team.timeZone, now);
  // A phone can still be finishing last night's game.
  const days = team.practice ? [team.practice.date] : [today, addDays(today, -1)];
  const extra = openExtra(team);
  const rooms = [
    ...days.map((day) => roomName(team.id, day)),
    ...(extra === null ? [] : [extraRoomName(team.id, extra)]),
  ];
  await Promise.all(rooms.map((name) => env.ROOMS.getByName(name).signOut(seat)));
}

async function room(request: Request, env: Env, now: Date): Promise<Response> {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return error(426, 'Expected a WebSocket');
  }
  // A WebSocket handshake is a GET, so the origin check above didn't cover it.
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  // Seat 1 connects before the partner joins, to hear the moment they do.
  const { team, claim } = found;

  if (team.practice) {
    const { date, puzzle } = team.practice;
    return env.ROOMS.getByName(roomName(team.id, date)).fetch(
      arrivalRequest(request, {
        teamId: team.id,
        date,
        seat: claim.seat,
        names: names(team),
        practice: puzzle,
      }),
    );
  }

  const { searchParams } = new URL(request.url);
  const asked = searchParams.get('extra');
  if (asked !== null) {
    const n = Number(asked);
    const extra = team.extras?.[n - 1];
    if (!extra) return error(404, 'No such game');
    // The partner's phone hears about the puzzle here, so its other teams should too.
    await shareSeen(seatsFromRequest(request), env);
    return env.ROOMS.getByName(extraRoomName(team.id, n)).fetch(
      arrivalRequest(request, {
        teamId: team.id,
        date: extra.date,
        seat: claim.seat,
        names: names(team),
        extra: { n, puzzle: extra.puzzle, by: extra.by },
      }),
    );
  }

  const today = roomDay(team, todayIn(team.timeZone, now));
  const date = await roomDateFor(searchParams.get('date'), today, () =>
    env.ROOMS.getByName(roomName(team.id, addDays(today, -1))).started(),
  );
  if (!puzzleOn(date)) return error(404, 'No puzzle today');
  return env.ROOMS.getByName(roomName(team.id, date)).fetch(
    arrivalRequest(request, { teamId: team.id, date, seat: claim.seat, names: names(team) }),
  );
}
