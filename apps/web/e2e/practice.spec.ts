import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { PlayerView, ServerMessage } from '@two-down/game';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config';
import { knowsTurns, opened, WIN } from './sample';

/**
 * Practice mode, end to end on the real Worker: a practice link unlocks one
 * phone, that phone starts a practice game, a partner joins without being
 * unlocked, and a forwarded link gets nobody else in. Practice puzzles are
 * picked by the server, so the test reads the words each phone is allowed to
 * see from what the server sent it.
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
  await knowsTurns(page);
  const views: PlayerView[] = [];
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      const message = JSON.parse(String(frame.payload)) as ServerMessage;
      if (message.type === 'view') views.push(message.view);
    });
  });
  return { page, views, close: () => context.close() };
}

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** A real 4- or 5-letter word spelled from `hand` that isn't `secret`. */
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

test('a practice link unlocks one phone, which plays a practice game kept out of stats', async ({
  browser,
  request,
}, info) => {
  // No token, no key routes: they answer like any route that doesn't exist.
  expect((await request.get('/api/practice/keys')).status()).toBe(404);
  const made = await request.post('/api/practice/keys', {
    headers: { authorization: `Bearer ${PRACTICE_ADMIN_TOKEN}` },
    data: { label: 'e2e', hours: 1, phones: 1 },
  });
  expect(made.status()).toBe(201);
  const { path } = (await made.json()) as { path: string };

  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  const cy = await phone(browser, info);

  // Nothing mentions practice until the phone is unlocked.
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Menu' }).click();
  await expect(sam.page.getByRole('button', { name: 'Practice game' })).toHaveCount(0);

  await sam.page.goto(path);
  await expect(
    sam.page.getByRole('heading', { level: 1, name: 'Practice games are on' }),
  ).toBeFocused();
  // The key leaves the address bar at once.
  await expect(sam.page).toHaveURL(/\/$/);
  await expectNoAxeViolations(sam.page);
  await sam.page.getByRole('button', { name: 'Start a practice game' }).click();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Practice' })).toBeFocused();
  await sam.page.getByLabel('Your name').fill('Sam');
  await sam.page.getByRole('button', { name: 'Start a practice game' }).click();
  await expect(
    sam.page.getByRole('heading', { level: 1, name: 'Invite someone to practice' }),
  ).toBeFocused();
  await expectNoAxeViolations(sam.page);
  const link = (await sam.page.locator('.invite-link-url').textContent()) ?? '';

  // The practice link was for one phone: forwarded, it does nothing.
  await maya.page.goto(path);
  await expect(
    maya.page.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeVisible();

  // The partner joins the game without being unlocked.
  await maya.page.goto(new URL(link).pathname);
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Sam invited you' })).toBeFocused();
  await expect(maya.page.getByText(/A practice game of 2 Down/)).toBeVisible();
  await maya.page.getByLabel('Your name').fill('Maya');
  await maya.page.getByRole('button', { name: 'Join Sam' }).click();

  // A forwarded game invite can't let a third person in.
  await cy.page.goto(new URL(link).pathname);
  await expect(
    cy.page.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeVisible();

  // The one who started goes first. The top bar says it's practice.
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(sam.page.locator('.top-bar-tag')).toHaveText('Practice');
  // Maya has never played, so her first turn is only about Sam's word.
  await opened(maya.page, 'Sam goes first');
  await expect(maya.page.getByRole('region')).toHaveCount(1);
  await expectNoAxeViolations(maya.page);
  await expectNoAxeViolations(sam.page);

  const samView = sam.views.at(-1);
  const mayaWord = samView?.words[2] ?? '';
  expect(samView?.words[1]).toBeNull();
  await sam.page.keyboard.type(hintFrom(samView?.hand ?? [], mayaWord));
  await sam.page.keyboard.press('Enter');
  await expect(
    maya.page.getByRole('heading', { level: 1, name: 'Now give Sam a hint' }),
  ).toBeVisible();

  const mayaView = maya.views.at(-1);
  const samWord = mayaView?.words[1] ?? '';
  await maya.page.keyboard.type(hintFrom(mayaView?.hand ?? [], samWord));
  await maya.page.keyboard.press('Enter');
  await opened(maya.page, 'Sam’s turn');

  // Sam solves first, then Maya, now on the screen with both words.
  await sam.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await sam.page.keyboard.type(samWord);
  await sam.page.keyboard.press('Enter');
  await expect(maya.page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await maya.page.keyboard.type(mayaWord);
  await maya.page.keyboard.press('Enter');

  for (const p of [sam.page, maya.page]) {
    await expect(p.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible(WIN);
    await expect(p.getByText('Practice game', { exact: true })).toBeVisible();
    // No share card, no stats: practice isn't the daily.
    await expect(p.getByRole('region', { name: 'Share your result' })).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'All stats' })).toHaveCount(0);
  }
  await expect(sam.page.getByRole('button', { name: 'Practice again' })).toBeVisible();
  await expect(maya.page.getByRole('button', { name: 'Practice again' })).toHaveCount(0);
  await expectNoAxeViolations(sam.page);

  // The partner comes back to the game from the menu, but can't start one of their own.
  await maya.page.getByRole('button', { name: 'Done' }).click();
  await maya.page.getByRole('button', { name: 'Menu' }).click();
  await maya.page.getByRole('button', { name: 'Practice game' }).click();
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Practice' })).toBeFocused();
  await expect(maya.page.getByRole('button', { name: 'With Sam' })).toBeVisible();
  await expect(maya.page.getByRole('button', { name: 'Start a practice game' })).toHaveCount(0);
  await expectNoAxeViolations(maya.page);

  // Revoking with --lock-phones takes practice away from the phones the key unlocked.
  const id = new URLSearchParams(path.split('?')[1]).get('key')?.split('.')[0] ?? '';
  const locked = await request.post(`/api/practice/keys/${id}/lock`, {
    headers: { authorization: `Bearer ${PRACTICE_ADMIN_TOKEN}` },
  });
  expect(((await locked.json()) as { locked: number }).locked).toBe(1);
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Menu' }).click();
  // Sam can still get back to the game that was going, but can't start a new one.
  await sam.page.getByRole('button', { name: 'Practice game' }).click();
  await expect(sam.page.getByRole('button', { name: 'With Maya' })).toBeVisible();
  await expect(sam.page.getByRole('button', { name: 'Start a practice game' })).toHaveCount(0);

  await sam.close();
  await maya.close();
  await cy.close();
});
