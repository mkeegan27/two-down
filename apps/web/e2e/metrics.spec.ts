import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config.ts';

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

test('counts who plays Down to one, and friends who guess', async ({ page, browser }) => {
  await page.goto(await linkTo(page));
  const labels = ['All players', 'Words cleared', 'Friends who guessed'];
  const read = () => Promise.all(labels.map((label) => number(page, label)));
  const before = await read();

  const friend = await (await browser.newContext()).newPage();
  await friend.goto('/lab/down-to-one/1/thread-phone');
  await expect(friend.getByRole('heading', { level: 1 })).toBeFocused();
  await friend.keyboard.type('dolphin');
  await friend.keyboard.press('Enter');
  await friend.getByRole('button', { name: 'Give some hints' }).click();
  await expect(friend.getByRole('heading', { level: 1, name: /possible$/ })).toBeFocused();
  await friend.keyboard.type('have');
  await friend.keyboard.press('Enter');
  await expect(friend.getByRole('heading', { name: 'Down to one, in one hint!' })).toBeFocused();

  // Other tests play it at the same time, so at least one more of each.
  await expect
    .poll(async () => {
      await page.reload();
      return (await read()).every((n, i) => n > (before[i] ?? 0));
    })
    .toBe(true);
  await friend.context().close();
});
