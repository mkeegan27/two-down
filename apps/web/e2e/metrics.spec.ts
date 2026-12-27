import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config.ts';
import { opened, startBot } from './sample';

/** The private metrics page, on the real Worker with its Metrics object. */

const number = async (page: Page, label: string) =>
  Number(
    await page
      .locator('dl > div')
      .filter({ has: page.locator('dt', { hasText: label }) })
      .locator('.value')
      .textContent(),
  );

async function linkTo(page: Page): Promise<string> {
  const link = await page.request.get('/api/metrics/link', {
    headers: { authorization: `Bearer ${PRACTICE_ADMIN_TOKEN}` },
  });
  return ((await link.json()) as { path: string }).path;
}

test('opens only from its link, and counts a new pair', async ({ page, playwright, baseURL }) => {
  // Without the key, it answers like any route that doesn't exist.
  expect((await page.request.get('/api/metrics')).status()).toBe(404);
  expect((await page.request.get('/api/metrics?key=wrong')).status()).toBe(404);
  expect((await page.request.get('/api/metrics/link')).status()).toBe(404);

  const path = await linkTo(page);
  await page.goto(path);
  await expect(page).toHaveURL(/\/api\/metrics$/);
  await expect(page.getByRole('heading', { level: 1, name: '2 Down metrics' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);

  const before = await number(page, 'All pairs');
  const phone = () => playwright.request.newContext({ ...(baseURL && { baseURL }) });
  const sam = await phone();
  const maya = await phone();
  const started = await sam.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  const { invite } = (await started.json()) as { invite: string };
  expect((await maya.post('/api/join', { data: { code: invite, name: 'Maya' } })).ok()).toBe(true);
  // Other tests pair phones on the same Worker at the same time, so at least one more.
  await expect
    .poll(async () => {
      await page.reload();
      return number(page, 'All pairs');
    })
    .toBeGreaterThan(before);
  await sam.dispose();
  await maya.dispose();
});

test('follows someone new from their first visit to starting a game', async ({ page, browser }) => {
  await page.goto(await linkTo(page));
  const read = async (table: string) => {
    const rows = page.getByRole('table', { name: table }).getByRole('row');
    const cells = await rows.locator('td:nth-of-type(1)').allTextContents();
    return cells.slice(0, 2).map(Number);
  };
  const before = {
    own: await read('Came on their own'),
    invited: await read('Came from an invite'),
  };

  const sam = await (await browser.newContext()).newPage();
  const counted = (p: Page) => p.waitForResponse('**/api/visit');
  await Promise.all([counted(sam), sam.goto('/')]);
  const started = await sam.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  const { invite } = (await started.json()) as { invite: string };
  // Opened again the same day, it has nothing more to say.
  let again = 0;
  sam.on('request', (request) => {
    if (request.url().endsWith('/api/visit')) again++;
  });
  await sam.reload();
  await expect(sam.getByRole('heading', { level: 1 })).toBeVisible();
  expect(again).toBe(0);

  const maya = await (await browser.newContext()).newPage();
  await Promise.all([counted(maya), maya.goto(`/join/${invite}`)]);
  await maya.request.post('/api/join', { data: { code: invite, name: 'Maya' } });

  await page.reload();
  // Other tests open the site at the same time, so at least one more of each.
  for (const [name, was] of [
    ['Came on their own', before.own],
    ['Came from an invite', before.invited],
  ] as const) {
    const now = await read(name);
    expect(now).toHaveLength(2);
    expect(now.every((n, i) => n > (was[i] ?? 0))).toBe(true);
  }
  await Promise.all([sam.context().close(), maya.context().close()]);
});

test('counts who plays Down to one', async ({ page, browser }) => {
  await page.goto(await linkTo(page));
  const labels = ['All players', 'Words cleared'];
  const read = () => Promise.all(labels.map((label) => number(page, label)));
  const before = await read();

  const player = await (await browser.newContext()).newPage();
  await player.goto('/down-to-one/2');
  await expect(player.getByRole('heading', { level: 1, name: /possible$/ })).toBeFocused();
  await player.keyboard.type('have');
  await player.keyboard.press('Enter');
  await expect(player.getByRole('heading', { name: 'Down to one, in one hint!' })).toBeFocused();

  // Other tests play it at the same time, so at least one more of each.
  await expect
    .poll(async () => {
      await page.reload();
      return (await read()).every((n, i) => n > (before[i] ?? 0));
    })
    .toBe(true);
  await player.context().close();
});

test('counts games with the bot', async ({ page, browser }) => {
  await page.goto(await linkTo(page));
  const labels = ['Everyone who has', 'Bot games'];
  const read = () => Promise.all(labels.map((label) => number(page, label)));
  const before = await read();

  const player = await (await browser.newContext()).newPage();
  await startBot(player);
  await player.goto('/');
  await player.getByRole('radio', { name: 'Bot' }).check();
  await player.getByRole('button', { name: 'Play with Bot' }).click();
  await opened(player, 'Your turn');
  await player.keyboard.type('hare');
  await player.keyboard.press('Enter');

  await expect
    .poll(async () => {
      await page.reload();
      return (await read()).every((n, i) => n > (before[i] ?? 0));
    })
    .toBe(true);
  await player.context().close();
});
