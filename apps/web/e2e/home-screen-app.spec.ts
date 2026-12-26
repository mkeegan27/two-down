import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { opened } from './sample';

/**
 * An iPhone's browser and its Home Screen app: one phone, but two cookie jars,
 * so each is a context of its own here. Both run as an iPhone in every
 * project, since nothing in this file shows anywhere else.
 */
async function iphone(browser: Browser, info: TestInfo, { app = false } = {}) {
  const context = await browser.newContext({
    ...devices['iPhone 15'],
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
    timezoneId: 'UTC',
  });
  if (app) {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true });
    });
  }
  const page = await context.newPage();
  return { page, close: () => context.close() };
}

/** Starts a team by `name`, with `partner` joined from another phone. Returns its id. */
async function pairUp(page: Page, partnerPage: Page, name: string, partner: string) {
  const started = await page.request.post('/api/team', { data: { name, timeZone: 'UTC' } });
  const { id, invite } = (await started.json()) as { id: string; invite: string };
  await partnerPage.request.post('/api/join', { data: { code: invite, name: partner } });
  return id;
}

const teamIds = async (page: Page) =>
  ((await (await page.request.get('/api/teams')).json()) as { id: string }[]).map((t) => t.id);

/**
 * Opens "Your teams" from the start screen. A phone with teams but nothing saved in the browser
 * shows the first-visit screen until they load, and its menu goes with it, so this waits.
 */
async function openTeams(page: Page) {
  await expect(page.getByRole('group', { name: 'Playing with' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: /^Your teams?$/ }).click();
}

/** Gets a code in the browser, from the screen it's on. */
async function showCode(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Get a code for the app' }).click();
  const spoken = page.locator('.app-code .short-code-tiles .visually-hidden');
  await expect(spoken).toHaveText(/^([A-Z] ){5}[A-Z]$/);
  return ((await spoken.textContent()) ?? '').replaceAll(' ', '');
}

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

test('brings a team joined in the browser into the Home Screen app, and both keep it', async ({
  browser,
}, info) => {
  const safari = await iphone(browser, info);
  const app = await iphone(browser, info, { app: true });
  const maya = await iphone(browser, info);
  const priya = await iphone(browser, info);
  // The app was added while Sam played with Maya only, so it has that team already.
  const first = await pairUp(safari.page, maya.page, 'Sam', 'Maya');
  await app.page.context().addCookies(await safari.page.context().cookies());
  const second = await pairUp(safari.page, priya.page, 'Sam', 'Priya');
  expect(await teamIds(app.page)).toEqual([first]);

  await safari.page.goto('/');
  await openTeams(safari.page);
  const code = await showCode(safari.page);
  await expectNoAxeViolations(safari.page);

  await app.page.goto('/');
  await openTeams(app.page);
  await expect(app.page.getByRole('button', { name: 'Get a code for the app' })).toHaveCount(0);
  await app.page.getByRole('button', { name: 'Type a code' }).click();
  await opened(app.page, 'Join with a code');
  const box = app.page.getByLabel('The 4 letters on your partner’s phone, or 6 from your browser');
  await box.fill(code.toLowerCase());
  await expect(box).toHaveValue(code);
  await expectNoAxeViolations(app.page);
  await app.page.getByRole('button', { name: 'Next' }).click();
  // The team that was missing is the one on screen.
  await expect(app.page.getByRole('button', { name: 'Play with Priya' })).toBeVisible();
  await expect(app.page.getByRole('radio', { name: 'Maya' })).toBeVisible();

  // Both are on both teams, and the partners weren't touched.
  for (const page of [safari.page, app.page]) expect(await teamIds(page)).toEqual([first, second]);
  expect(await teamIds(priya.page)).toEqual([second]);

  // The code worked once.
  const again = await priya.page.request.post('/api/teams/bring', { data: { code } });
  expect(again.status()).toBe(404);
  await Promise.all([safari, app, maya, priya].map((p) => p.close()));
});

test('brings teams to a Home Screen app that opened as if you were new', async ({
  browser,
}, info) => {
  const safari = await iphone(browser, info);
  const app = await iphone(browser, info, { app: true });
  const maya = await iphone(browser, info);
  await pairUp(safari.page, maya.page, 'Sam', 'Maya');
  await safari.page.goto('/');
  await openTeams(safari.page);
  const code = await showCode(safari.page);

  await app.page.goto('/');
  await app.page.getByRole('button', { name: 'Already playing in your browser?' }).click();
  await opened(app.page, 'Join with a code');
  const box = app.page.getByLabel('or 6 from your browser');
  await box.fill(code === 'BBBBBB' ? 'CCCCCC' : 'BBBBBB');
  await app.page.getByRole('button', { name: 'Next' }).click();
  await expect(app.page.getByRole('alert')).toHaveText(
    'That code doesn’t match. Check it in your browser, or get a new one there.',
  );
  await box.fill(code);
  await app.page.getByRole('button', { name: 'Next' }).click();
  await expect(app.page.getByRole('button', { name: 'Play with Maya' })).toBeVisible();

  // A second code has nothing left to bring.
  await safari.page.reload();
  await openTeams(safari.page);
  const spare = await showCode(safari.page);
  await openTeams(app.page);
  await app.page.getByRole('button', { name: 'Type a code' }).click();
  await opened(app.page, 'Join with a code');
  await box.fill(spare);
  await app.page.getByRole('button', { name: 'Next' }).click();
  await expect(app.page.getByRole('alert')).toHaveText('All your teams are here already.');
  await Promise.all([safari, app, maya].map((p) => p.close()));
});

test('a seat that moves to a new phone leaves the browser and the app alike', async ({
  browser,
}, info) => {
  const safari = await iphone(browser, info);
  const app = await iphone(browser, info, { app: true });
  const maya = await iphone(browser, info);
  const phone = await iphone(browser, info);
  const id = await pairUp(safari.page, maya.page, 'Sam', 'Maya');
  const made = await safari.page.request.post('/api/teams/code');
  const { code } = (await made.json()) as { code: string };
  await app.page.request.post('/api/teams/bring', { data: { code } });
  expect(await teamIds(app.page)).toEqual([id]);

  // A code still waiting when the seat moves brings nothing.
  const waiting = await safari.page.request.post('/api/teams/code');
  const late = (await waiting.json()) as { code: string };
  const link = await maya.page.request.post('/api/team/invite');
  const { invite } = (await link.json()) as { invite: string };
  await phone.page.request.post('/api/join', { data: { code: invite, name: 'Sam' } });
  expect(await teamIds(safari.page)).toEqual([]);
  expect(await teamIds(app.page)).toEqual([]);
  const brought = await app.page.request.post('/api/teams/bring', { data: { code: late.code } });
  expect(await brought.json()).toEqual({ teams: [], added: [] });
  expect(await teamIds(phone.page)).toEqual([id]);
  await Promise.all([safari, app, maya, phone].map((p) => p.close()));
});

test('keeps the code for later when the app is on too many teams', async ({ browser }, info) => {
  const safari = await iphone(browser, info);
  const app = await iphone(browser, info, { app: true });
  const start = (page: Page) =>
    page.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  await start(safari.page);
  for (let i = 0; i < 20; i++) await start(app.page);
  const made = await safari.page.request.post('/api/teams/code');
  const { code } = (await made.json()) as { code: string };
  const bring = () => app.page.request.post('/api/teams/bring', { data: { code } });
  expect((await bring()).status()).toBe(409);
  await app.page.request.post('/api/team/leave');
  expect((await bring()).status()).toBe(200);
  expect(await teamIds(app.page)).toHaveLength(20);
  // A phone on no team has nothing to make a code for.
  const nobody = await iphone(browser, info);
  expect((await nobody.page.request.post('/api/teams/code')).status()).toBe(401);
  await Promise.all([safari, app, nobody].map((p) => p.close()));
});

test('shows nothing about the app on Android, which shares its teams', async ({
  browser,
}, info) => {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
  });
  const page = await context.newPage();
  await page.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  await page.goto('/');
  await openTeams(page);
  await opened(page, 'Your team');
  await expect(page.getByText(/Home Screen/)).toHaveCount(0);
  await context.close();
});
