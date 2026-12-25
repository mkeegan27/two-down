import { expect, test, type Page } from '@playwright/test';
import { opened, playedBefore } from './sample';

/**
 * What players see once the site has used up its day on Cloudflare. That can't
 * be done for real here, so its answers are stood in for.
 */

test.use({ timezoneId: 'America/New_York' });

const FULL = '2 Down is full right now. Try again after 7 PM.';

/** Cloudflare's answer in place of the server's. */
const CLOUDFLARES = {
  status: 429,
  json: { title: 'Error 1027: Worker exceeded free tier limit', status: 429 },
};
/** The server's, when only its storage has stopped. */
const SERVERS = { status: 503, json: { error: '2 Down is full', full: 'today' } };

async function fill(page: Page, answer: typeof CLOUDFLARES | typeof SERVERS) {
  await page.route('**/api/**', (route) => route.fulfill(answer));
}

for (const [who, answer] of [
  ['Cloudflare', CLOUDFLARES],
  ['the server', SERVERS],
] as const) {
  test(`says 2 Down is full, and when to come back, when ${who} does`, async ({ page }) => {
    await fill(page, answer);
    await page.goto('/');
    await page.getByRole('button', { name: 'Start a game with a friend' }).click();
    await expect(page.getByRole('alert')).toHaveText(FULL);

    // An invite isn't used up, so it can be opened later.
    await page.goto('/join/sample.invite');
    await opened(page, 'Couldn’t open your invite');
    await expect(page.getByText(FULL)).toBeVisible();

    await page.goto('/down-to-one/day1');
    await opened(page, 'Couldn’t get the word');
    await expect(page.getByText(FULL)).toBeVisible();
  });
}

test('says so to someone coming back, and lets them in once there’s room', async ({ page }) => {
  await playedBefore(page);
  await fill(page, CLOUDFLARES);
  await page.goto('/');
  await expect(page.getByText(FULL)).toBeVisible();
  await page.unroute('**/api/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(FULL)).toHaveCount(0);
});

test('says so in a game that can’t connect, until it does', async ({ page }) => {
  const started = await page.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  const { invite } = (await started.json()) as { invite: string };
  await page.context().clearCookies();
  await page.request.post('/api/join', { data: { code: invite, name: 'Maya' } });
  await playedBefore(page);
  let full = true;
  await page.routeWebSocket(/\/api\/room/, (ws) => {
    if (full) void ws.close();
    else ws.connectToServer();
  });
  await page.route(/\/api\/team\?/, (route) => (full ? route.fulfill(SERVERS) : route.continue()));
  await page.goto('/');
  await page.getByRole('button', { name: 'Play with Sam' }).click();
  await expect(page.getByRole('alert')).toHaveText(FULL);
  full = false;
  await expect(page.getByRole('heading', { level: 1, name: /turn$/ })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(FULL)).toHaveCount(0);
});
