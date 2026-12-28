import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { settle } from './sample';

/** Wrong addresses, on the real Worker: a real 404 status, and a page with a way back. */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const path of ['/nowhere', '/.env', '/api/nowhere', '/api/metrics', '/api/join/%E0%A4%A']) {
  test(`shows the not-found page at ${path}`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
    // Without this, Cloudflare adds its analytics script to the page.
    expect(response?.headers()['cache-control']).toContain('no-transform');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeFocused();
    // The screen fades in, and half-faded text fails the contrast check.
    await settle(page);
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(violations).toEqual([]);

    await page.getByRole('button', { name: 'Go to 2 Down' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
}

test('opens the privacy page from the start screen, with a way back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('opens the about page from the start screen, with how to play', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'About' }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole('heading', { level: 1, name: 'About 2 Down' })).toBeFocused();
  // The screen fades in, and half-faded text fails the contrast check.
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('moves to those pages and back without loading a new page', async ({ page }) => {
  await page.goto('/');
  // Gone if the page is loaded again.
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  const stayed = () => page.evaluate(() => 'stayed' in window);
  const heading = (name: string) => page.getByRole('heading', { level: 1, name });

  await page.getByRole('link', { name: 'About' }).click();
  await expect(heading('About 2 Down')).toBeFocused();
  await page.goBack();
  await expect(heading('2 Down')).toBeVisible();
  await page.goForward();
  await expect(heading('About 2 Down')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(heading('2 Down')).toBeVisible();
  expect(await stayed()).toBe(true);
});

test('goes back to the start from a page opened by its link', async ({ page }) => {
  await page.goto('/about');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('says a garbled join link doesn’t work', async ({ page }) => {
  await page.goto('/join/%E0%A4%A');
  await expect(
    page.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeFocused();
});

test('answers the app itself with JSON, never the page', async ({ request }) => {
  for (const path of ['/api/nowhere', '/api/join/%E0%A4%A', '/api/code/%E0%A4%A']) {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toContain('application/json');
  }
});

test('still opens the app at its own addresses', async ({ request }) => {
  for (const path of [
    '/',
    '/about',
    '/privacy',
    '/join/some.code',
    '/hint/some.code',
    '/play',
    '/play/some-team',
    '/practice?key=x',
  ]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
  }
});

test('lets search engines list the public pages, and no one’s invite or game', async ({
  request,
}) => {
  const robots = async (path: string) =>
    (await request.get(path, { maxRedirects: 0 })).headers()['x-robots-tag'];
  for (const path of ['/', '/about', '/privacy', '/down-to-one', '/down-to-one/words']) {
    expect(await robots(path), path).toBeUndefined();
  }
  for (const path of [
    '/join/some.code',
    '/hint',
    '/hint/some.code',
    '/play',
    '/play/some-team',
    '/practice?key=x',
    '/lab',
    '/lab/party',
  ]) {
    expect(await robots(path), path).toBe('noindex');
  }
});

test('previews an invite with a hint in it with its own card', async ({ request }) => {
  const card = async (path: string) => {
    const response = await request.get(path);
    expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
    const html = await response.text();
    return (property: string) =>
      new RegExp(`property="og:${property}"\\s+content="([^"]*)"`).exec(html)?.[1];
  };
  const hint = await card('/hint/some.code');
  expect(hint('title')).toBe('A hint is waiting for you');
  const picture = new URL(hint('image') ?? '').pathname;
  expect((await request.get(picture)).headers()['content-type']).toBe('image/png');

  // A plain invite has no hint in it, so it keeps the game's own card.
  const plain = await card('/join/some.code');
  expect(plain('title')).toBe('2 Down');
});
