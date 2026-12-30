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
 *                           hint to send with the invite: { hint: { puzzle, word } }
 *   POST /api/team/invite   a fresh join link for the partner's seat
 *   POST /api/team/leave    leave the team, and delete what it knows about this player
 *   POST /api/team/code     a fresh four-letter code for the open link
 *   GET  /api/team/stats    lifetime stats for the pair and each player
 *   GET  /api/team/games    the pair's finished games, newest first, a page at a time
 *                           (?after= the last one of the page before, ?have= the ones
 *                           this phone already has, which come without their views)
 *   GET  /api/team/today    this phone's view of today's game, for the start screen,
 *                           and of yesterday's if it can still be finished
 *   GET  /api/code/:code    the join link a four-letter code stands for
 *   GET  /api/join/:code    who a join link is from, and the hint in it, unless this
 *                           player has seen its words with someone else
 *   GET  /api/join/:code/turn            the friend's tiles, before they join
 *   GET  /api/join/:code/turn?hint=hold  the same with their hint played, or why not
 *   POST /api/join          take the seat: { code, name, hint? }, playing the hint if there's one
 *   POST /api/team/extra    start an extra game, or find the one that's going
 *   GET  /api/room          WebSocket to today's game room (?date= to resume last night's)
 *
 * A phone proves its seats with the httpOnly cookie. It can hold a seat on a
 * few teams: the routes act for the team named in `?team=<id>`, or the
 * phone's first team (its saved partner) when none is named. Every route that
 * changes something also checks the request came from this site.
 */

import {
  addDays,
  currentSeat,
  partnerOf,
  viewFor,
  type SentGames,
  type PlayerView,
  type Seat,
  type TeamInfo,
} from '@two-down/game';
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
  spend,
  todayIn,
  withoutSeat,
  withSeat,
} from '@two-down/pair/server';
import { practiceSeatCookie, practiceSeatsFromRequest, seatFromRequest } from './practice-seats.ts';
import { EXTRA_COUNT, json, notFound, puzzleOn } from './api.ts';
import { arrivalRequest, type Env } from './objects.ts';
import { gamesCost } from './limits.ts';
import { answerHint, answerMessage, openingKey, openingOf, openWithHint } from './opening.ts';
import { callerOf, remember, samePlayer } from './player.ts';
import { enterFunnel } from './visits-live.ts';
import {
  extraRoomName,
  labRoomName,
  roomDateFor,
  roomName,
  unfinished,
  type RoomRecord,
} from './referee.ts';
import {
  extrasLeft,
  openExtra,
  openExtras,
  roomDay,
  waitingHint,
  type TeamRecord,
} from './teams.ts';
import { ownKey, parseOwnKey } from './words.ts';

/** No team route answer should ever be cached: they're about one phone. */
const PRIVATE = { 'cache-control': 'private, no-store' };
const MAX_BODY_BYTES = 1024;
const MOVED = 'This game is on another team now';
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
  if (pathname === '/api/team/games' && method === 'GET') return pastGames(request, env, now);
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
  const n = openExtra(team);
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
    ...(team.knowTurns?.includes(seat) && { knowsTurns: true as const }),
    ...(team.opening && today !== calendarDay && { late: true as const }),
    ...(EXTRA_COUNT > 0 &&
      (paired(team) || team.opening?.game !== undefined) &&
      !team.practice && {
        extra: {
          open: n,
          left: extrasLeft(team),
          ...((!paired(team) || (n !== null && team.extras?.[n - 1]?.date === today)) && {
            today: true as const,
          }),
        },
      }),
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
  // Its games are on another team now, which the phone finds among its teams.
  if (found.team.moved) return answer({ moved: found.team.moved.team });
  return answer(teamInfo(found.team, found.claim.seat, now));
}

interface LiveSeat {
  claim: SeatClaim;
  team: TeamRecord;
}

/**
 * The seats in this phone's cookie that still work, with their teams. Where a
 * team has become part of another between the same two people, that one's here instead.
 */
async function liveSeats(request: Request, env: Env): Promise<LiveSeat[]> {
  const found = await Promise.all(
    seatsFromRequest(request).map(async (claim) => ({
      claim,
      team: await env.TEAMS.getByName(claim.teamId).forSeat(claim.seat, await sha256(claim.token)),
    })),
  );
  const live = found.filter((f): f is LiveSeat => f.team !== null);
  const seats = live.filter((f) => !f.team.moved);
  for (const { claim, team } of live) {
    const to = team.moved;
    if (!to || seats.some((s) => s.claim.teamId === to.team)) continue;
    // This phone only knew the team by its old name. Its token opens the seat there from now on.
    const seat = to.flip ? partnerOf(claim.seat) : claim.seat;
    const stub = env.TEAMS.getByName(to.team);
    const tokenHash = await sha256(claim.token);
    await stub.letIn(seat, tokenHash, to.at);
    const there = await stub.forSeat(seat, tokenHash);
    if (there) seats.push({ claim: { teamId: to.team, seat, token: claim.token }, team: there });
  }
  return seats;
}

/** Whether a game is waiting for the player whose view this is. */
const isWaiting = (view: PlayerView | null) =>
  view !== null &&
  view.turns.length > 0 &&
  view.status === 'playing' &&
  !view.gaveUp &&
  currentSeat(view) === view.seat;

/** Whether `seat` has a turn to take in one of the team's games today. */
async function waitingFor(env: Env, { claim, team }: LiveSeat, now: Date): Promise<boolean> {
  if (!paired(team)) return false;
  const n = openExtra(team);
  const day = roomDay(team, todayIn(team.timeZone, now));
  const views = await Promise.all(
    [roomName(team.id, day), ...(n === null ? [] : [extraRoomName(team.id, n)])].map((name) =>
      env.ROOMS.getByName(name).peek(claim.seat),
    ),
  );
  return views.some(isWaiting);
}

/**
 * Every team this phone is on, saved partner first. A seat that no longer
 * works (moved to another phone, say) is dropped from the cookie.
 */
async function getTeams(request: Request, env: Env, now: Date): Promise<Response> {
  const seats = seatsFromRequest(request);
  if (seats.length === 0) return answer([]);
  const caller = await callerOf(request, env);
  const live = await liveSeats(request, env);
  // With one partner there's nobody else to look out for.
  const waiting = await Promise.all(
    live.map(async (f) => (live.length > 1 ? waitingFor(env, f, now) : undefined)),
  );
  const headers =
    live.length === seats.length && live.every((f, i) => f.claim.teamId === seats[i]?.teamId)
      ? {}
      : {
          'set-cookie': seatCookie(
            live.map((f) => f.claim),
            new URL(request.url),
          ),
        };
  return remember(
    caller,
    answer(
      live.map(({ claim, team }, i) => ({
        ...teamInfo(team, claim.seat, now),
        ...(waiting[i] !== undefined && { waiting: waiting[i] }),
      })),
      200,
      headers,
    ),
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
  // The app and the browser are one person, so their two lists become one.
  const caller = await callerOf(request, env);
  await Promise.all(
    added.map(async ({ teamId, seat, token }) =>
      env.TEAMS.getByName(teamId).playedBy(seat, await sha256(token), caller.id),
    ),
  );
  const found = await Promise.all(
    added.map(async (claim) => ({
      claim,
      team: await env.TEAMS.getByName(claim.teamId).forSeat(claim.seat, await sha256(claim.token)),
    })),
  );
  const all = [...live, ...found.filter((f): f is LiveSeat => f.team !== null)];
  // A partner the app and the browser each met separately turns out to be one partner.
  const { seats, into } = await oneTeamEach(env, all, now);
  return remember(
    caller,
    answer(
      {
        teams: seats.map(({ claim, team }) => teamInfo(team, claim.seat, now)),
        added: [...new Set(added.map(({ teamId }) => into.get(teamId) ?? teamId))],
      },
      200,
      {
        'set-cookie': seatCookie(
          seats.map((l) => l.claim),
          new URL(request.url),
        ),
      },
    ),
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
 * The pair's finished games as this phone may see them, each from its own
 * room. A finished game never changes, so rooms aren't asked for ones the phone has.
 */
async function pastGames(request: Request, env: Env, now: Date): Promise<Response> {
  const found = await seated(request, env);
  if (!found) return error(401, 'No team on this phone');
  const { team, claim } = found;
  if (team.practice) return error(404, 'No list for a practice game');
  const { searchParams } = new URL(request.url);
  const after = searchParams.get('after');
  const have = new Set(searchParams.get('have')?.split(','));
  const page = await env.TEAMS.getByName(team.id).finished(todayIn(team.timeZone, now), after);
  if (!page) return error(401, 'No team on this phone');
  const cost = gamesCost(page.games.filter((g) => !have.has(g.id)).length);
  if (cost > 0 && !(await spend(env, requestKey(request), cost))) {
    return error(429, 'Too many requests. Wait a minute.');
  }
  const games = await Promise.all(
    page.games.map(async (game) => {
      if (have.has(game.id)) return [game];
      const { date, extra } = game;
      const name = extra === undefined ? roomName(team.id, date) : extraRoomName(team.id, extra);
      const view = await env.ROOMS.getByName(name).peek(claim.seat);
      return view ? [{ ...game, view }] : [];
    }),
  );
  return answer({ games: games.flat(), more: page.more } satisfies SentGames);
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
  const stub = env.TEAMS.getByName(team.id);
  const latest = n === null ? undefined : team.extras?.[n - 1];
  const [view, extra, before, daily] = await Promise.all([
    peekAt(date),
    n === null ? null : env.ROOMS.getByName(extraRoomName(team.id, n)).peek(claim.seat),
    // A practice game, or a hint opened late, already keeps its own day.
    date === calendarDay && paired(team) ? peekAt(lastNight) : null,
    team.practice ? false : stub.onDaysPuzzle(date),
  ]);
  // The game an invite opened with, or one after the day's, can be left for the morning too.
  const lateExtra = n !== null && latest?.date === lastNight && unfinished(extra);
  return answer({
    date,
    daily,
    view,
    yesterday: unfinished(before)
      ? { date: lastNight, view: before }
      : lateExtra
        ? { date: lastNight, view: extra, extra: n }
        : null,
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
  const team = await stub.startExtra(claim.seat, tokenHash, todayIn(found.timeZone, now));
  if (!team) return error(409, 'No extra games left');
  return answer(teamInfo(team, claim.seat, now));
}

async function startTeam(request: Request, env: Env, now: Date): Promise<Response> {
  const body = await readBody(request);
  const name = cleanName(body?.name);
  if (!body || !name) return error(400, 'Send { name, timeZone }');
  const seats = seatsFromRequest(request);
  if (seats.length >= MAX_SEATS) return error(409, 'This phone is on too many teams');

  const timeZone = cleanTimeZone(body.timeZone);
  const date = todayIn(timeZone, now);
  const id = newTeamId();
  // `date` is what a page opened before invites had words of their own calls it.
  const sent = body.hint as { puzzle?: unknown; date?: unknown; word?: unknown } | null | undefined;
  const puzzle = sent ? parseOwnKey(sent.puzzle ?? sent.date) : null;
  let opened: RoomRecord | null = null;
  const caller = await callerOf(request, env);
  if (sent) {
    if (!puzzle) return error(410, 'Those words aren’t open any more');
    const outcome = openWithHint(id, date, puzzle, sent.word);
    if (outcome?.kind !== 'changed') return error(400, 'That hint can’t be played');
    opened = outcome.room;
    // Each invite gets its own words, even with two tabs open on the same ones.
    if (!(await env.PLAYERS.getByName(caller.id).sent(puzzle, extraRoomName(id, 1)))) {
      return error(410, 'Those words aren’t open any more');
    }
  }
  const opening = opened && openingOf(opened);

  const token = newSeatToken();
  const tokenHash = await sha256(token);
  const stub = env.TEAMS.getByName(id);
  const started = await stub.create({
    id,
    name,
    timeZone,
    tokenHash,
    inviteSecret: newInviteSecret(),
    now: now.getTime(),
    players: { 1: caller.id },
    ...(opening &&
      puzzle && {
        opening,
        extras: [{ puzzle: Number(puzzle.slice(4)), date, by: 1, invite: true }],
      }),
  });
  // 96 random bits won't collide, but a taken id is refused rather than overwritten.
  const created = started ? await stub.forSeat(1, tokenHash) : null;
  if (!created) return error(500, 'Couldn’t start a team');
  if (opened) await env.ROOMS.getByName(extraRoomName(id, 1)).open(opened, names(created));
  const team = await withShortCode(env, created, now);
  const nextSeats = withSeat(seats, { teamId: id, seat: 1, token });
  const response = answer(teamInfo(team, 1, now), 201, {
    'set-cookie': seatCookie(nextSeats, new URL(request.url)),
  });
  return remember(caller, await enterFunnel(request, env, caller.id, 'started', response));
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

/** Whether the team's invited seat is being offered to the one who sent it, on another phone of theirs. */
async function sentByCaller(env: Env, team: TeamRecord, seat: Seat, caller: string) {
  const from = team.players?.[partnerOf(seat)];
  return !team.seats[seat] && from !== undefined && samePlayer(env, from, caller);
}

/** Holds the words in an invite for the player who just opened it. False if they've seen them. */
const holdInvite = async (env: Env, team: TeamRecord, caller: string) => {
  const n = team.opening?.game;
  const game = n === undefined ? undefined : team.extras?.[n - 1];
  if (n === undefined || !game) return true;
  return env.PLAYERS.getByName(caller).hold(ownKey(game.puzzle), extraRoomName(team.id, n));
};

async function peek(request: Request, code: string, env: Env, now: Date): Promise<Response> {
  const parsed = parseInvite(decodePart(code));
  if (!parsed) return error(404, 'No such link');
  const stub = env.TEAMS.getByName(parsed.teamId);
  const found = await stub.peek(parsed.secret, now.getTime());
  if (!found) {
    const closed = await stub.closedLink(parsed.secret, now.getTime());
    const joined = closed?.taken && (await joinedAs(request, env, parsed.teamId));
    // Tapped again by someone who's in: it takes them to the game.
    if (joined) return answer({ joined });
    const { from, taken } = closed ?? {};
    return answer(
      { error: LINK_GONE, ...(from && { from }), ...(from && taken && { taken }) },
      410,
    );
  }
  const { team, seat } = found;
  const about = {
    from: team.seats[partnerOf(seat)]?.name ?? null,
    // A seat moving to a new phone keeps its name.
    name: team.seats[seat]?.name ?? null,
    seat,
  };
  const opening = waitingHint(team, todayIn(team.timeZone, now));
  // Theirs already, so the words in it aren't held for them.
  const own = { ...about, own: true, ...(opening && { hint: opening.hint }) };
  if (await isOwnInvite(request, env, found)) return answer(own);
  if (team.practice) return answer({ ...about, practice: true });
  const caller = await callerOf(request, env);
  if (await sentByCaller(env, team, seat, caller.id)) {
    return remember(caller, answer(own));
  }
  const fresh = !opening || (await holdInvite(env, team, caller.id));
  return remember(
    caller,
    answer({ ...about, ...(opening && fresh && { hint: opening.hint, length: opening.length }) }),
  );
}

/** The team this phone plays on through `teamId`, which may have become part of another, or null. */
async function joinedAs(request: Request, env: Env, teamId: string): Promise<string | null> {
  const claim = seatsFromRequest(request).find((s) => s.teamId === teamId);
  if (claim) {
    const team = await env.TEAMS.getByName(teamId).forSeat(claim.seat, await sha256(claim.token));
    return team ? (team.moved?.team ?? team.id) : null;
  }
  // The phone has already let go of a team that became part of another.
  const to = await env.TEAMS.getByName(teamId).movedTo();
  return to && seatsFromRequest(request).some((s) => s.teamId === to) ? to : null;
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
  const { team, seat } = found;
  const caller = await callerOf(request, env);
  // Their partner's word is in this view, so whoever sent the link can't look.
  if (
    (await isOwnInvite(request, env, found)) ||
    (await sentByCaller(env, team, seat, caller.id))
  ) {
    return error(403, 'This is your own invite');
  }
  const opening = waitingHint(team, todayIn(team.timeZone, now));
  if (!opening || !(await holdInvite(env, team, caller.id))) {
    return error(404, 'No hint in this link');
  }
  const game = opening.game;
  const outcome = answerHint(
    openingKey(team),
    opening,
    new URL(request.url).searchParams.get('hint'),
  );
  if (!outcome) return error(400, 'Send a word');
  if (outcome.kind === 'refused') {
    const { reason, detail } = outcome.reply;
    return remember(caller, answer({ refused: reason, detail }));
  }
  // Which game it is, as the app's drafts know it.
  const puzzle = game === undefined ? opening.date : `extra-${game}`;
  return remember(caller, answer({ puzzle, view: viewFor(outcome.room.state, seat) }));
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
  const caller = practice ? null : await callerOf(request, env);
  if (caller && (await sentByCaller(env, invited.team, invited.seat, caller.id))) {
    return error(403, 'This is your own invite');
  }

  const token = newSeatToken();
  const tokenHash = await sha256(token);
  const today = todayIn(invited.team.timeZone, now);
  const claimed = await stub.claim({
    secret: parsed.secret,
    name,
    tokenHash,
    now: now.getTime(),
    today,
    ...(caller && { player: caller.id }),
  });
  if (!claimed) return error(410, LINK_GONE);

  let { team, seat } = claimed;
  const url = new URL(request.url);
  let nextSeats = withSeat(seats, { teamId: team.id, seat, token });
  if (!caller) {
    if (invited.team.seats[seat]) await signOutOldPhone(env, team, seat, now);
    await env.ROOMS.getByName(roomName(team.id, roomDay(team, today))).refresh(names(team));
    return answer(teamInfo(team, seat, now), 200, {
      'set-cookie': practiceSeatCookie(nextSeats, url),
    });
  }

  if (invited.team.seats[seat]) {
    await signOutOldPhone(env, team, seat, now);
    const shared = await sharedBrowser(request, env, team, seat);
    // Someone else's list if so, which starts out as a copy of what this seat's player has had.
    await stub.seatMoved(seat, tokenHash, shared ? newSeatToken() : caller.id);
    await tellRooms(env, team, today);
  } else {
    team = (await stub.welcome(seat, today)) ?? team;
    const answered = answerMessage(body?.hint);
    // Read from before the claim, which uses it up.
    const game = invited.team.opening?.game;
    // Before the rooms are told, so the sender never sees a join that's still missing its hint.
    if (answered && game !== undefined) {
      const room = env.ROOMS.getByName(extraRoomName(team.id, game));
      await room.joinedWith(names(team), seat, answered);
    }
    await tellRooms(env, team, today);
    // Checked after joining: if two people open each other's invites at the
    // same moment, whichever of them gets here last sees both teams.
    const them = team.players?.[partnerOf(seat)];
    const joined: LiveSeat = { claim: { teamId: team.id, seat, token }, team };
    // The other phone may have got here first, so one of these can lead to this very team.
    const others = (await liveSeats(request, env)).filter((l) => l.team.id !== team.id);
    const { seats: settled, into } = await oneTeamEach(env, [...others, joined], now, them);
    nextSeats = settled.map((l) => l.claim);
    const kept = settled.find((l) => l.team.id === (into.get(team.id) ?? team.id));
    if (kept) ({ team, seat } = { team: kept.team, seat: kept.claim.seat });
  }
  const response = answer(teamInfo(team, seat, now), 200, {
    'set-cookie': seatCookie(nextSeats, url),
  });
  // A seat moving to a new phone isn't someone new.
  const joined = !invited.team.seats[claimed.seat];
  return remember(
    caller,
    joined ? await enterFunnel(request, env, caller.id, 'joined', response) : response,
  );
}

/**
 * Whether a phone that has just taken over `seat` is already on another team
 * with the same partner. Two people only have one team, so it's a browser that
 * two of that partner's friends share.
 */
async function sharedBrowser(
  request: Request,
  env: Env,
  team: TeamRecord,
  seat: Seat,
): Promise<boolean> {
  const partner = team.players?.[partnerOf(seat)];
  if (partner === undefined) return false;
  const others = (await liveSeats(request, env)).filter((l) => l.team.id !== team.id);
  const same = await Promise.all(
    others.map(async (l) => {
      const theirs = l.team.players?.[partnerOf(l.claim.seat)];
      return theirs !== undefined && samePlayer(env, partner, theirs);
    }),
  );
  return same.includes(true);
}

/** Tells the rooms a team has open who's on it, so a partner on the invite screen sees the join. */
async function tellRooms(env: Env, team: TeamRecord, today: string): Promise<void> {
  const n = openExtra(team);
  const rooms = [
    roomName(team.id, roomDay(team, today)),
    ...(n === null ? [] : [extraRoomName(team.id, n)]),
  ];
  await Promise.all(rooms.map((name) => env.ROOMS.getByName(name).refresh(names(team))));
}

/**
 * Two people only ever have one team. Where one player has more than one of these
 * seats with the same partner, the oldest is kept and takes in the others' games. Everyone
 * who settles the same teams picks the same one to keep, so it's safe for both
 * players' phones to do it at once. Given `partner`, it only looks at teams with them.
 * `into` says where each team that went has gone.
 */
async function oneTeamEach(
  env: Env,
  live: readonly LiveSeat[],
  now: Date,
  partner?: string,
): Promise<{ seats: LiveSeat[]; into: Map<string, string> }> {
  const age = ({ team }: LiveSeat) => `${String(team.createdAt).padStart(16, '0')}${team.id}`;
  const oldest = live.toSorted((a, b) => (age(a) < age(b) ? -1 : 1));
  const whose = await Promise.all(
    oldest.map(async ({ team, claim }) => {
      const id = paired(team) ? team.players?.[partnerOf(claim.seat)] : undefined;
      return id === undefined ? null : env.PLAYERS.getByName(id).whose(id);
    }),
  );
  // Two friends of one partner can share this browser, each with a team of their own.
  const mine = await Promise.all(
    oldest.map(async ({ team, claim }) => {
      const id = team.players?.[claim.seat];
      return id === undefined ? null : env.PLAYERS.getByName(id).whose(id);
    }),
  );
  const only = partner === undefined ? null : await env.PLAYERS.getByName(partner).whose(partner);
  const into = new Map<string, string>();
  const kept = new Map<string, TeamRecord>();
  for (const [i, { team, claim }] of oldest.entries()) {
    const first = whose.findIndex((id, j) => id === whose[i] && mine[j] === mine[i]);
    const keep = oldest[first];
    if (!whose[i] || (only && whose[i] !== only) || first === i || !keep) continue;
    const next = await env.TEAMS.getByName(keep.team.id).takeIn(
      team.id,
      keep.claim.seat !== claim.seat,
      todayIn(keep.team.timeZone, now),
      now.getTime(),
    );
    if (!next) continue;
    into.set(team.id, next.id);
    kept.set(next.id, next);
  }
  const seats = live
    .filter((l) => !into.has(l.team.id))
    .map((l) => ({ ...l, team: kept.get(l.team.id) ?? l.team }));
  return { seats, into };
}

/** Cuts off the phone that held `seat` until now, in any room it may still have open. */
async function signOutOldPhone(env: Env, team: TeamRecord, seat: Seat, now: Date): Promise<void> {
  const today = todayIn(team.timeZone, now);
  // A phone can still be finishing last night's game.
  const days = team.practice ? [team.practice.date] : [today, addDays(today, -1)];
  const rooms = [
    ...days.map((day) => roomName(team.id, day)),
    ...openExtras(team).map((n) => extraRoomName(team.id, n)),
  ];
  await Promise.all([
    ...rooms.map((name) => env.ROOMS.getByName(name).signOut(seat)),
    ...(team.lab ?? []).map((game) => env.LAB.getByName(labRoomName(team.id, game)).signOut(seat)),
  ]);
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
  if (team.moved) return error(410, MOVED);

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
    return env.ROOMS.getByName(extraRoomName(team.id, n)).fetch(
      arrivalRequest(request, {
        teamId: team.id,
        date: extra.date,
        seat: claim.seat,
        names: names(team),
        extra: { n, ...extra },
      }),
    );
  }

  const today = roomDay(team, todayIn(team.timeZone, now));
  const date = await roomDateFor(searchParams.get('date'), today, () =>
    env.ROOMS.getByName(roomName(team.id, addDays(today, -1))).started(),
  );
  if (!puzzleOn(date)) return error(404, 'No puzzle today');
  // Nothing is picked until both are here: what suits them depends on who joins.
  const day =
    paired(team) && date === today ? await env.TEAMS.getByName(team.id).dayGame(date) : undefined;
  if (day === null) return error(410, MOVED);
  return env.ROOMS.getByName(roomName(team.id, date)).fetch(
    arrivalRequest(request, {
      teamId: team.id,
      date,
      seat: claim.seat,
      names: names(team),
      ...(day && { day }),
    }),
  );
}
