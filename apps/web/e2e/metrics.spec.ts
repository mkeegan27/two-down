import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config.ts';

/** The private metrics page, on the real Worker with its Metrics object. */

const allPairs = async (page: Page) =>
  Number(
    await page
      .locator('dl > div')
      .filter({ has: page.locator('dt', { hasText: 'All pairs' }) })
      .locator('.value')
      .textContent(),
  );

test('opens only from its link, and counts a new pair', async ({ page, playwright, baseURL }) => {
  // Without the key, it answers like any route that doesn't exist.
  expect((await page.request.get('/api/metrics')).status()).toBe(404);
  expect((await page.request.get('/api/metrics?key=wrong')).status()).toBe(404);
  expect((await page.request.get('/api/metrics/link')).status()).toBe(404);

  const link = await page.request.get('/api/metrics/link', {
    headers: { authorization: `Bearer ${PRACTICE_ADMIN_TOKEN}` },
  });
  const { path } = (await link.json()) as { path: string };
  await page.goto(path);
  await expect(page).toHaveURL(/\/api\/metrics$/);
  await expect(page.getByRole('heading', { level: 1, name: '2 Down metrics' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);

  const before = await allPairs(page);
  const phone = () => playwright.request.newContext({ ...(baseURL && { baseURL }) });
  const sam = await phone();
  const mike = await phone();
  const started = await sam.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  const { invite } = (await started.json()) as { invite: string };
  expect((await mike.post('/api/join', { data: { code: invite, name: 'Mike' } })).ok()).toBe(true);
  // Other tests pair phones on the same Worker at the same time, so at least one more.
  await expect
    .poll(async () => {
      await page.reload();
      return allPairs(page);
    })
    .toBeGreaterThan(before);
  await sam.dispose();
  await mike.dispose();
});
