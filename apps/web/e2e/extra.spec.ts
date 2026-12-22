import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { PlayerView, ServerMessage } from '@two-down/game';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config.ts';
import { opened } from './sample';

/**
 * Extra games, end to end on the real Worker: a pair starts one from the start
 * screen, both phones land in it, and it leaves the day's game and the stats
 * alone. The server picks the puzzle, so the test reads the words each phone
 * is allowed to see from what the server sent it.
 */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const dictionary = readFileSync(new URL('../../../data/dictionary.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean);

async function phone(browser: Browser, info: TestInfo) {
  const device = info.project.name === 'iphone' ? devices['iPhone 15'] : devices['Pixel 7'];
  const context = await browser.newContext({
    ...device,
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
    timezoneId: 'UTC',
  });
  const page = await context.newPage();
  const views: PlayerView[] = [];
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      const message = JSON.parse(String(frame.payload)) as ServerMessage;
      if (message.type === 'view' && message.extra !== undefined) views.push(message.view);
    });
  });
  return { page, views, close: () => context.close() };
}

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** A real 4- or 5-letter word spelled from `hand` that isn't part of `secret`. */
function hintFrom(hand: readonly string[], secret: string): string {
  const found = dictionary.find((w) => {
    if (w.length < 4 || w.length > 5 || secret.includes(w)) return false;
    const left = [...hand];
    for (const letter of w) {
      const i = left.indexOf(letter);
      if (i < 0) return false;
      left.splice(i, 1);
    }
    return true;
  });
  if (!found) throw new Error('No hint in this hand');
  return found;
}

test('a pair plays an extra game that leaves the daily alone', async ({ browser }, info) => {
  const sam = await phone(browser, info);
  const mike = await phone(browser, info);

  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await sam.page.getByRole('button', { name: 'Just send a link' }).click();
  await opened(sam.page, 'Start a game with a friend');
  await sam.page.getByLabel('Your name').fill('Sam');
  await sam.page.getByRole('button', { name: 'Start a team' }).click();
  const link = (await sam.page.locator('.invite-link-url').textContent()) ?? '';
  await mike.page.goto(new URL(link).pathname);
  await opened(mike.page, 'Sam invited you');
  await mike.page.getByLabel('Your name').fill('Mike');
  await mike.page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(mike.page.getByRole('main')).toHaveClass(/turn/);

  // Mike starts it, so Mike goes first.
  await mike.page.goto('/');
  const row = (page: Page, name: string) =>
    page.getByRole('region', { name: `Extra games with ${name}` });
  await expect(row(mike.page, 'Sam')).toContainText('6 letters each. 5 of 5 left.');
  await expectNoAxeViolations(mike.page);
  await mike.page.getByRole('button', { name: 'Play an extra game' }).click();
  await expect(mike.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeFocused();
  await expect(mike.page.locator('.top-bar-tag')).toHaveText('Extra');
  await expectNoAxeViolations(mike.page);

  // What's being tried out survives closing the page.
  const view = mike.views.at(-1);
  expect(view?.lengths).toEqual({ 1: 6, 2: 6 });
  const samWord = view?.words[1] ?? '';
  const hint = hintFrom(view?.hand ?? [], samWord);
  await mike.page.keyboard.type(hint);
  await mike.page.reload();
  await mike.page.getByRole('button', { name: 'Continue the extra game' }).click();
  await mike.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  await expect(mike.page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();

  // Sam finds the same game waiting, rather than starting another.
  await sam.page.goto('/');
  await expect(row(sam.page, 'Mike')).toContainText('Your turn.');
  await sam.page.getByRole('button', { name: 'Continue the extra game' }).click();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeFocused();
  const mikeWord = sam.views.at(-1)?.words[2] ?? '';
  await sam.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await sam.page.keyboard.type(samWord);
  await sam.page.keyboard.press('Enter');
  await expect(mike.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await mike.page.keyboard.type(mikeWord);
  await mike.page.keyboard.press('Enter');

  for (const p of [sam.page, mike.page]) {
    await expect(p.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible();
    await expect(p.getByText('Extra game', { exact: true })).toBeVisible();
    await expect(p.getByRole('region', { name: 'Share your result' })).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'All stats' })).toHaveCount(0);
    await expect(p.getByText('6 letters each. 4 of 5 left.')).toBeVisible();
  }
  await expectNoAxeViolations(sam.page);

  // Straight into the next one, from a link too.
  await sam.page.getByRole('button', { name: 'Play an extra game' }).click();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeFocused();
  expect(sam.views.at(-1)?.words[2]).not.toBe(mikeWord);
  const teams = (await (await mike.page.request.get('/api/teams')).json()) as { id: string }[];
  const id = teams[0]?.id ?? '';
  await mike.page.goto(`/play/${id}?extra=2`);
  await expect(mike.page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();
  await expect(mike.page.locator('.top-bar-tag')).toHaveText('Extra');

  // The day's game hasn't been touched, and neither have the stats.
  const stats = await mike.page.request.get(`/api/team/stats?team=${id}`);
  expect(((await stats.json()) as { pair: { played: number } }).pair.played).toBe(0);
  await mike.page.goto('/');
  await mike.page.getByRole('button', { name: 'Play with Sam' }).click();
  await expect(mike.page.locator('.turn')).toBeVisible();
  await expect(mike.page.locator('.top-bar-tag')).toHaveCount(0);

  // Both took a turn, so metrics has them as two people who've tried one.
  const link2 = await mike.page.request.get('/api/metrics/link', {
    headers: { authorization: `Bearer ${PRACTICE_ADMIN_TOKEN}` },
  });
  const { path } = (await link2.json()) as { path: string };
  await mike.page.goto(path);
  const tried = mike.page
    .locator('dl > div')
    .filter({ has: mike.page.locator('dt', { hasText: 'Tried one' }) })
    .locator('.value');
  // Other tests may share the Worker, so at least these two.
  await expect
    .poll(async () => {
      await mike.page.reload();
      return Number(await tried.textContent());
    })
    .toBeGreaterThanOrEqual(2);

  await sam.close();
  await mike.close();
});
