import {
  devices,
  expect,
  test,
  type Browser,
  type Page,
  type TestInfo,
  type WebSocketRoute,
} from '@playwright/test';
import type { ClientMessage, ServerMessage, TeamInfo } from '@two-down/game';
import { knowsTurns, opened, realWord, shortHint } from './sample';

/**
 * What happens when two phones don't behave: connections that drop at the
 * wrong moment, two people acting at once, links opened by the wrong person,
 * and requests the app would never send. Teams are paired over the API, so
 * these tests don't depend on how the invite screens look.
 */

const NAMES = { sam: 'Sam', maya: 'Maya' };

async function phone(browser: Browser, info: TestInfo, timezoneId = 'UTC') {
  const device = info.project.name === 'iphone' ? devices['iPhone 15'] : devices['Pixel 7'];
  const context = await browser.newContext({
    ...device,
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
    timezoneId,
  });
  const page = await context.newPage();
  await knowsTurns(page);
  return { page, close: () => context.close() };
}

async function startTeam(page: Page, name = NAMES.sam): Promise<TeamInfo> {
  const res = await page.request.post('/api/team', { data: { name, timeZone: 'UTC' } });
  expect(res.status()).toBe(201);
  return (await res.json()) as TeamInfo;
}

const joinTeam = (page: Page, code: string | null, name = NAMES.maya) =>
  page.request.post('/api/join', { data: { code, name } });

/** Sam starts a team and Maya joins it. Neither has opened the game yet. */
async function pair(sam: Page, maya: Page, names = NAMES): Promise<TeamInfo> {
  const team = await startTeam(sam, names.sam);
  expect((await joinTeam(maya, team.invite, names.maya)).status()).toBe(200);
  return team;
}

/** Straight into today's game, from a partner's play link. */
async function openGame(page: Page, team: TeamInfo) {
  await page.goto(`/play/${team.id}`);
  await expect(page.locator('.turn')).toBeVisible();
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** Whichever phone moves first today, then the other. */
async function inTurnOrder<T extends { page: Page }>(a: T, b: T): Promise<[T, T]> {
  await expect(heading(a.page)).toHaveText(/turn$/);
  return (await heading(a.page).textContent()) === 'Your turn' ? [a, b] : [b, a];
}

/** Puts a switch on a phone's connection to the game, before it connects. */
async function flakyConnection(page: Page) {
  let open: WebSocketRoute | null = null;
  const link = {
    /** Whether it can connect at all. */
    up: true,
    /** Whether the server's messages arrive. */
    hear: true,
    /** Whether this phone's messages reach the server. */
    speak: true,
    /** The address of every connection it made. */
    connects: [] as string[],
    drop: async () => {
      await open?.close();
    },
  };
  await page.routeWebSocket(/\/api\/room/, (ws) => {
    if (!link.up) {
      void ws.close();
      return;
    }
    open = ws;
    link.connects.push(ws.url());
    const server = ws.connectToServer();
    server.onMessage((message) => {
      if (link.hear) ws.send(message);
    });
    ws.onMessage((message) => {
      if (link.speak) server.send(message);
    });
  });
  return link;
}

/**
 * Sends raw messages into today's room from inside a page, one at a time, and
 * returns the first view and then the answer to each. Later views are skipped:
 * they also come when the partner connects. Before the partner joins there's no
 * view, as there are no words yet: pass `alone`.
 */
function talk(
  page: Page,
  teamId: string,
  messages: (ClientMessage | string)[],
  { alone = false } = {},
) {
  return page.evaluate(
    async ([id, raw, alone]) => {
      const ws = new WebSocket(`ws://${location.host}/api/room?team=${id}`);
      const heard: unknown[] = [];
      let wake: (() => void) | undefined;
      ws.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as { type: string };
        if (message.type === 'view' && heard.length > 0) return;
        heard.push(message);
        wake?.();
      };
      const next = async (count: number) => {
        while (heard.length < count) {
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
      };
      if (alone) await new Promise((resolve) => (ws.onopen = resolve));
      else await next(1);
      for (const [i, message] of raw.entries()) {
        ws.send(message);
        await next(i + (alone ? 1 : 2));
      }
      ws.close();
      return heard;
    },
    [teamId, messages.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))), alone] as const,
  ) as Promise<ServerMessage[]>;
}

const reasons = (messages: ServerMessage[]) =>
  messages.map((m) => (m.type === 'refused' ? m.reason : m.type));

test('keeps a hint that could not be sent, and sends it once the connection is back', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const links = new Map([
    [s.page, await flakyConnection(s.page)],
    [m.page, await flakyConnection(m.page)],
  ]);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  const link = links.get(first.page);
  if (!link) throw new Error('no link');
  const hint = await shortHint(first.page);
  const play = first.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` });

  link.up = false;
  await link.drop();
  await first.page.keyboard.type(hint);
  // Enter, not Play: the button turns into Reconnecting a moment after the drop.
  await first.page.keyboard.press('Enter');
  await expect(first.page.getByRole('alert')).toHaveText('Not connected. Trying again…');
  // Play is the one thing that can't be done. The word stays, and so do the keys.
  await expect(first.page.getByRole('button', { name: 'Reconnecting' })).toBeDisabled();
  await expect(first.page.getByRole('button', { name: 'Shuffle tiles' })).toBeEnabled();

  link.up = true;
  // Play comes back with the connection, and one tap is enough.
  await play.click();
  await expect(heading(second.page)).toHaveText('Your turn', { timeout: 10_000 });
  await expect(
    second.page.getByRole('list', { name: /^Hints from/ }).getByRole('listitem'),
  ).toHaveCount(1);
  await Promise.all([s.close(), m.close()]);
});

test('connects again when a hint gets no answer on a connection that looks open', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const links = new Map([
    [s.page, await flakyConnection(s.page)],
    [m.page, await flakyConnection(m.page)],
  ]);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  const link = links.get(first.page);
  if (!link) throw new Error('no link');
  const hint = await shortHint(first.page);

  // Nothing gets through either way, and nothing says so.
  link.speak = false;
  link.hear = false;
  link.up = false;
  await first.page.keyboard.type(hint);
  await first.page.keyboard.press('Enter');
  await expect(first.page.getByRole('alert')).toHaveText('Not connected. Trying again…', {
    timeout: 15_000,
  });
  await expect(first.page.getByRole('button', { name: 'Reconnecting' })).toBeDisabled();

  link.speak = true;
  link.hear = true;
  link.up = true;
  await first.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  await expect(heading(second.page)).toHaveText('Your turn', { timeout: 10_000 });
  await Promise.all([s.close(), m.close()]);
});

test('clears a hint that did go through when the connection dropped before the answer', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const links = new Map([
    [s.page, await flakyConnection(s.page)],
    [m.page, await flakyConnection(m.page)],
  ]);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  const link = links.get(first.page);
  if (!link) throw new Error('no link');
  const hint = await shortHint(first.page);

  link.hear = false;
  await first.page.keyboard.type(hint);
  await first.page.keyboard.press('Enter');
  await expect(heading(second.page)).toHaveText('Your turn');
  await link.drop();
  link.hear = true;

  // Back online: it's the partner's turn, nothing is left on the rack, and nothing says it failed.
  await expect(heading(first.page)).not.toHaveText('Your turn', { timeout: 15_000 });
  await expect(first.page.getByRole('button', { name: /^Hint for \w+$/ }).first()).toBeVisible();
  await expect(first.page.getByRole('button', { name: new RegExp(`${hint}:`, 'i') })).toHaveCount(
    0,
  );
  await expect(first.page.getByRole('alert')).toHaveCount(0);
  await Promise.all([s.close(), m.close()]);
});

test('gives a seat to only one of two phones that open the same link at once', async ({
  browser,
}, info) => {
  const phones = await Promise.all([0, 1, 2].map(() => phone(browser, info)));
  const [s, m, n] = phones.map((p) => p.page) as [Page, Page, Page];
  const { invite } = await startTeam(s);
  const answers = await Promise.all([joinTeam(m, invite), joinTeam(n, invite, 'Nat')]);
  expect(answers.map((a) => a.status()).sort()).toEqual([200, 410]);
  await Promise.all(phones.map((p) => p.close()));
});

test('will not let whoever started a team use up their own invite', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const { invite } = await startTeam(s.page);

  // Sam taps the link to see what it looks like.
  await s.page.goto(`/join/${invite ?? ''}`);
  await expect(
    s.page.getByRole('heading', { level: 1, name: 'This is your own invite' }),
  ).toBeFocused();
  expect((await joinTeam(s.page, invite, 'Sam')).status()).toBe(403);

  // Sam still has the seat, and the link still works for Maya.
  const [team] = (await (await s.page.request.get('/api/teams')).json()) as TeamInfo[];
  expect(team).toMatchObject({ seat: 1, names: { 1: 'Sam', 2: null } });
  expect((await joinTeam(m.page, invite)).status()).toBe(200);
  await Promise.all([s.close(), m.close()]);
});

test('brings a player who left back into the same game with a new link', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first] = await inTurnOrder(s, m);
  await first.page.keyboard.type(await shortHint(first.page));
  await first.page.keyboard.press('Enter');
  await expect(heading(first.page)).not.toHaveText('Your turn');

  expect((await m.page.request.post(`/api/team/leave?team=${team.id}`)).status()).toBe(204);
  expect(await (await m.page.request.get('/api/teams')).json()).toEqual([]);
  const fresh = await s.page.request.post('/api/team/invite');
  expect((await joinTeam(m.page, ((await fresh.json()) as TeamInfo).invite)).status()).toBe(200);

  await openGame(m.page, team);
  await expect(m.page.getByRole('list', { name: /^Hints/ }).getByRole('listitem')).toHaveCount(1);
  await Promise.all([s.close(), m.close()]);
});

test('forgets a player who leaves, and the whole team once both have', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);

  // Maya leaves from her menu while Sam is in the game.
  await m.page.goto('/');
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Your team' }).click();
  await m.page.getByRole('button', { name: 'Leave this team' }).click();
  await expect(m.page.getByRole('group')).toContainText('We’ll delete your name from it.');
  await m.page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(m.page.getByRole('button', { name: 'Play on two phones' })).toBeVisible();

  await expect(heading(s.page)).toHaveText('Invite your partner');
  const [left] = (await (await s.page.request.get('/api/teams')).json()) as TeamInfo[];
  expect(left).toMatchObject({ names: { 1: 'Sam', 2: null } });

  // Sam still has the game, until they leave too.
  const today = await s.page.request.get(`/api/team/today?team=${team.id}`);
  expect(((await today.json()) as { view: unknown }).view).not.toBeNull();
  expect((await s.page.request.post(`/api/team/leave?team=${team.id}`)).status()).toBe(204);
  expect(await (await s.page.request.get('/api/teams')).json()).toEqual([]);
  expect((await joinTeam(m.page, team.invite)).status()).toBe(410);
  await Promise.all([s.close(), m.close()]);
});

test('puts partners in different time zones in the same game', async ({ browser }, info) => {
  // Kiritimati is 14 hours ahead of UTC and Pago Pago 11 behind: never the same date.
  const s = await phone(browser, info, 'Pacific/Kiritimati');
  const m = await phone(browser, info, 'Pacific/Pago_Pago');
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  await first.page.keyboard.type(await shortHint(first.page));
  await first.page.keyboard.press('Enter');
  await expect(heading(second.page)).toHaveText('Your turn');
  await expect(
    second.page.getByRole('list', { name: /^Hints from/ }).getByRole('listitem'),
  ).toHaveCount(1);
  await Promise.all([s.close(), m.close()]);
});

test('says how to get back in when a play link opens on a phone that is not on the team', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const n = await phone(browser, info);
  const team = await startTeam(s.page);
  await n.page.goto(`/play/${team.id}`);
  await opened(n.page, 'Your game isn’t saved here');
  await expect(n.page.getByText('It’s under Your team, in the menu')).toBeVisible();
  await expect(n.page).toHaveURL(/\/$/);
  await expect(n.page.locator('.turn')).toHaveCount(0);
  await n.page.getByRole('button', { name: 'Go to 2 Down' }).click();
  await expect(n.page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  await Promise.all([s.close(), n.close()]);
});

test('shows a name as typed, whatever is in it', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const names = { sam: '<b>Sam</b> & Co', maya: 'Zoë 🐸' };
  const team = await pair(s.page, m.page, names);
  await openGame(s.page, team);
  await openGame(m.page, team);
  await expect(s.page.getByRole('heading', { name: `${names.maya}’s word` })).toBeVisible();
  await expect(m.page.getByRole('heading', { name: `${names.sam}’s word` })).toBeVisible();
  await Promise.all([s.close(), m.close()]);
});

test('holds the game until the partner joins, and turns away nonsense', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const team = await startTeam(s.page);
  await s.page.goto('/');
  await m.page.goto('/');
  const move: ClientMessage = { type: 'move', turn: 1, move: { kind: 'hint', word: 'zzz' } };
  expect(reasons(await talk(s.page, team.id, [move], { alone: true }))).toEqual([
    // There are no words to play with until there's someone to pick them for.
    'bad-message',
  ]);

  await joinTeam(m.page, team.invite);
  const junk = ['', 'hello', '[]', '{"type":"win"}', `"${'x'.repeat(2000)}"`];
  expect(reasons(await talk(m.page, team.id, junk))).toEqual([
    'view',
    ...junk.map(() => 'bad-message'),
  ]);
  // Neither can move out of turn, or play on a turn that hasn't come.
  const later: ClientMessage = { ...move, turn: 5 };
  for (const p of [s.page, m.page]) {
    expect(reasons(await talk(p, team.id, [later]))).toEqual(['view', 'stale']);
  }
  const both = await Promise.all([s.page, m.page].map((p) => talk(p, team.id, [move])));
  const refused = both.flatMap(reasons).filter((r) => r !== 'view');
  expect(refused.sort()).toEqual(['not-in-hand', 'not-your-turn']);
  await Promise.all([s.close(), m.close()]);
});

test('shows a move in every tab the player has open', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first] = await inTurnOrder(s, m);
  const tab = await first.page.context().newPage();
  await openGame(tab, team);
  await first.page.keyboard.type(await shortHint(first.page));
  await first.page.keyboard.press('Enter');
  await expect(heading(first.page)).not.toHaveText('Your turn');
  await expect(heading(tab)).not.toHaveText('Your turn');
  await expect(
    tab.getByRole('list', { name: /^Hints you gave/ }).getByRole('listitem'),
  ).toHaveCount(1);
  await Promise.all([s.close(), m.close()]);
});

test('stops a phone at twenty teams, and keeps the twenty', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const other = await phone(browser, info);
  for (let i = 0; i < 20; i++) await startTeam(s.page);
  const another = await s.page.request.post('/api/team', { data: { name: 'Sam' } });
  expect(another.status()).toBe(409);
  const { invite } = await startTeam(other.page, 'Alex');
  expect((await joinTeam(s.page, invite, 'Sam')).status()).toBe(409);
  expect(await (await s.page.request.get('/api/teams')).json()).toHaveLength(20);
  // Being full didn't use up Alex's link.
  expect((await s.page.request.get(`/api/join/${invite ?? ''}`)).status()).toBe(200);
  await Promise.all([s.close(), other.close()]);
});

test('refuses requests the app would never send', async ({ browser, request }, info) => {
  const s = await phone(browser, info);
  const bodies = [
    '',
    'null',
    '[]',
    '{}',
    '{"name":"  "}',
    `{"name":"Sam","pad":"${'x'.repeat(1100)}"}`,
  ];
  for (const data of bodies) {
    const res = await request.post('/api/team', {
      data,
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status(), data.slice(0, 40)).toBe(400);
  }
  // Another site can't act with this phone's cookie.
  const team = await startTeam(s.page);
  const elsewhere = { origin: 'https://evil.example' };
  for (const path of ['/api/team', '/api/team/invite', '/api/team/leave', '/api/join']) {
    expect((await s.page.request.post(path, { headers: elsewhere })).status(), path).toBe(403);
  }
  expect((await s.page.request.get('/api/room')).status()).toBe(426);

  // A made-up seat gets nothing, and is dropped from the cookie.
  const cookie = `seat=${team.id}.1.${'A'.repeat(43)}`;
  for (const path of ['/api/team', '/api/team/today', '/api/team/stats']) {
    expect((await request.get(path, { headers: { cookie } })).status(), path).toBe(401);
  }
  const teams = await request.get('/api/teams', { headers: { cookie } });
  expect(await teams.json()).toEqual([]);
  expect(teams.headers()['set-cookie']).toContain('seat=;');
  await s.close();
});

test('starts no team for a first hint that can’t be played', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const opening = await s.page.request.get('/api/opening');
  const { puzzle } = (await opening.json()) as { puzzle: string };
  const send = async (hint: unknown) =>
    (
      await s.page.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC', hint } })
    ).status();
  // The day's words, ones that don't exist, or nothing at all.
  for (const other of [`day:${new Date().toISOString().slice(0, 10)}`, 'own:99999', 'own:', null]) {
    expect(await send({ puzzle: other, word: 'hare' }), String(other)).toBeGreaterThanOrEqual(400);
  }
  // Not in the starter's tiles, too short, or not a word.
  for (const word of ['zzzz', 'a', 'ha re', 7, null]) {
    expect(await send({ puzzle, word }), String(word)).toBe(400);
  }
  expect(await (await s.page.request.get('/api/teams')).json()).toEqual([]);
  await s.close();
});

/** The phone comes back into view, which is when it checks what has changed. */
const wake = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('says to wait after too many wrong codes', async ({ browser }, info) => {
  const s = await phone(browser, info);
  // The server's count is tested on its own; every phone here shares one address.
  await s.page.route('**/api/code/*', (route) =>
    route.fulfill({ status: 429, json: { error: 'Too many tries' } }),
  );
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'Join with a code' }).click();
  await opened(s.page, 'Join with a code');
  await s.page.getByLabel('The 4 letters on your partner’s phone').fill('BKTR');
  await s.page.getByRole('button', { name: 'Next' }).click();
  await expect(s.page.getByRole('alert')).toHaveText(
    'Too many tries. Wait a few minutes, then try again.',
  );
  await s.close();
});

test('offers a new link when the invite on screen has expired', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const team = await startTeam(s.page);
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'Invite your partner' }).click();
  await expect(s.page.locator('.invite-link-url')).toContainText(team.invite ?? 'none');

  // A day later, the server no longer offers the link.
  await s.page.route('**/api/teams', (route) =>
    route.fulfill({ json: [{ ...team, invite: null, shortCode: null }] }),
  );
  await wake(s.page);
  await expect(s.page.getByText('They’ll need a new link to join.')).toBeVisible();
  await s.page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(s.page.locator('.invite-link-url')).toBeVisible();
  await expect(s.page.locator('.invite-link-url')).not.toContainText(team.invite ?? 'none');
  await s.close();
});

test('asks for a new hint when the words went out from another tab while it was being spelled', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  // Playing the hint finds that this phone is on to other words.
  await s.page.route('**/api/opening?*hint=*', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, puzzle: 'own:99999' } });
  });
  const tiles = s.page.waitForResponse(/\/api\/opening/);
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'Start a game with a friend' }).click();
  const { view } = (await (await tiles).json()) as { view: { hand: string[] } };
  await expect(heading(s.page)).toHaveText('Start with a hint');
  await s.page.keyboard.type(await realWord(s.page, view.hand));
  await s.page.keyboard.press('Enter');
  await expect(s.page.getByRole('alert')).toHaveText('There are new words now. Spell a new hint.');
  await expect(heading(s.page)).toHaveText('Start with a hint');
  await s.close();
});

test('shows the results even when stats can’t be loaded', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const team = await pair(s.page, m.page);
  await s.page.goto('/');
  await m.page.goto('/');
  // Both agree to reveal, which ends the game. The answer to each is a new view.
  for (const p of [s.page, m.page]) {
    await p.evaluate(
      (id) =>
        new Promise<void>((resolve) => {
          const ws = new WebSocket(`ws://${location.host}/api/room?team=${id}`);
          let views = 0;
          ws.onmessage = () => {
            views += 1;
            if (views === 1) ws.send('{"type":"reveal"}');
            else {
              ws.close();
              resolve();
            }
          };
        }),
      team.id,
    );
  }
  await s.page.route('**/api/team/stats*', (route) => route.abort());
  await s.page.goto(`/play/${team.id}`);
  await expect(heading(s.page)).toHaveText('The words were…');
  await expect(s.page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(s.page.getByRole('button', { name: 'All stats' })).toHaveCount(0);
  await Promise.all([s.close(), m.close()]);
});

test('stays in a two-phone game past midnight, even after reconnecting', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const links = new Map([
    [s.page, await flakyConnection(s.page)],
    [m.page, await flakyConnection(m.page)],
  ]);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  const link = links.get(first.page);
  if (!link) throw new Error('no link');
  const hint = await shortHint(first.page);

  // The server says the team's day has moved on, and then the connection drops.
  await first.page.route('**/api/teams', (route) =>
    route.fulfill({ json: [{ ...team, names: { 1: 'Sam', 2: 'Maya' }, today: '2030-01-01' }] }),
  );
  await wake(first.page);
  const before = link.connects.length;
  await link.drop();
  await expect.poll(() => link.connects.length).toBeGreaterThan(before);
  // It asks for the day it was playing, not the new one.
  expect(link.connects.at(-1)).toContain(`date=${team.today}`);

  await first.page.keyboard.type(hint);
  await first.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  await expect(heading(second.page)).toHaveText('Your turn');
  await Promise.all([s.close(), m.close()]);
});

test('keeps a hint the server was too busy for', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  let busy = true;
  for (const p of [s.page, m.page]) {
    await p.routeWebSocket(/\/api\/room/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        // Only a move hears back. A letter being typed is just dropped.
        const move = String(message).includes('"type":"move"');
        if (busy && move) ws.send(JSON.stringify({ type: 'refused', reason: 'too-fast' }));
        else if (!busy) server.send(message);
      });
    });
  }
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  const hint = await shortHint(first.page);
  await first.page.keyboard.type(hint);
  await first.page.keyboard.press('Enter');
  await expect(first.page.getByRole('alert')).toHaveText(
    'That was a lot at once. Wait a minute, then try again.',
  );
  busy = false;
  await first.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  await expect(heading(second.page)).toHaveText('Your turn');
  await Promise.all([s.close(), m.close()]);
});

test('leaving right after playing a hint still sends it', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const team = await pair(s.page, m.page);
  await openGame(s.page, team);
  await openGame(m.page, team);
  const [first, second] = await inTurnOrder(s, m);
  await first.page.keyboard.type(await shortHint(first.page));
  await first.page.keyboard.press('Enter');
  await first.page.getByRole('button', { name: 'Back' }).click();
  await opened(first.page, '2 Down');
  await expect(heading(second.page)).toHaveText('Your turn');
  // Nothing on the start screen is left waiting.
  await first.page.getByRole('button', { name: /^(Play with|See your game)/ }).click();
  await expect(heading(first.page)).toHaveText(/’s turn$/);
  await Promise.all([s.close(), m.close()]);
});

test('leaves a game partway to play with someone else, and comes back to it', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const z = await phone(browser, info);
  const withMaya = await pair(s.page, m.page);
  await pair(s.page, z.page, { sam: 'Sam', maya: 'Zoe' });
  await openGame(s.page, withMaya);
  await openGame(m.page, withMaya);
  // Maya waits on Sam: if he goes first today, they each play a hint to get there.
  const play = async (page: Page) => {
    const hint = await shortHint(page);
    await page.keyboard.type(hint);
    await page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  };
  const [first] = await inTurnOrder(s, m);
  await play(first.page);
  if (first === s) {
    await expect(heading(m.page)).toHaveText('Your turn');
    await play(m.page);
  }
  await expect(heading(s.page)).toHaveText('Your turn');
  await expect(m.page.getByRole('button', { name: 'Sam is playing…' })).toBeVisible();

  // Sam tries out a hint, then leaves the game without reloading the page.
  const next = await shortHint(s.page);
  await s.page.keyboard.type(next);
  await s.page.getByRole('button', { name: 'Back' }).click();
  await opened(s.page, '2 Down');
  // Maya's phone can tell he isn't looking, and offers to call him back.
  await expect(m.page.getByRole('button', { name: /^(Text|Copy link for) Sam$/ })).toBeVisible();

  await s.page.getByRole('radio', { name: 'Zoe' }).check();
  await s.page.getByRole('button', { name: 'Play with Zoe' }).click();
  await expect(heading(s.page)).toHaveText(/^(Your|Zoe’s) turn$/);
  await expect(s.page.getByRole('heading', { name: 'Zoe’s word' })).toBeVisible();
  await expect(s.page.getByRole('list', { name: /^Hints/ })).toHaveCount(0);
  await s.page.getByRole('button', { name: 'Back' }).click();

  // The game with Maya is as it was, letters and all.
  await s.page.getByRole('radio', { name: 'Maya' }).check();
  await s.page.getByRole('button', { name: 'Play with Maya' }).click();
  await expect(
    s.page.getByRole('button', { name: new RegExp(`^Hint for Maya: ${next}`, 'i') }),
  ).toBeVisible();
  await Promise.all([s.close(), m.close(), z.close()]);
});
