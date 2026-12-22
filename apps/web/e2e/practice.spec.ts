import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { PlayerView, ServerMessage } from '@two-down/game';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config';
import { opened } from './sample';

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
  const mike = await phone(browser, info);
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
  await mike.page.goto(path);
  await expect(
    mike.page.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeVisible();

  // The partner joins the game without being unlocked.
  await mike.page.goto(new URL(link).pathname);
  await expect(mike.page.getByRole('heading', { level: 1, name: 'Sam invited you' })).toBeFocused();
  await expect(mike.page.getByText(/A practice game of 2 Down/)).toBeVisible();
  await mike.page.getByLabel('Your name').fill('Mike');
  await mike.page.getByRole('button', { name: 'Join Sam' }).click();

  // A forwarded game invite can't let a third person in.
  await cy.page.goto(new URL(link).pathname);
  await expect(
    cy.page.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeVisible();

  // The one who started goes first. The top bar says it's practice.
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(sam.page.locator('.top-bar-tag')).toHaveText('Practice');
  // Mike has never played, so until he has taken a turn he sees one word at a time: Sam's, for now.
  await opened(mike.page, 'Sam goes first');
  await expect(mike.page.getByRole('region')).toHaveCount(1);
  await expectNoAxeViolations(mike.page);
  await expectNoAxeViolations(sam.page);

  const samView = sam.views.at(-1);
  const mikeWord = samView?.words[2] ?? '';
  expect(samView?.words[1]).toBeNull();
  await sam.page.keyboard.type(hintFrom(samView?.hand ?? [], mikeWord));
  await sam.page.keyboard.press('Enter');
  // The hint lands, and the screen turns to his own word.
  await opened(mike.page, 'Can you get your word?');

  const samWord = mike.views.at(-1)?.words[1] ?? '';
  await mike.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await mike.page.keyboard.type(mikeWord);
  await mike.page.keyboard.press('Enter');
  await expect(sam.page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await sam.page.keyboard.type(samWord);
  await sam.page.keyboard.press('Enter');

  for (const p of [sam.page, mike.page]) {
    await expect(p.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible();
    await expect(p.getByText('Practice game', { exact: true })).toBeVisible();
    // No share card, no stats: practice isn't the daily.
    await expect(p.getByRole('region', { name: 'Share your result' })).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'All stats' })).toHaveCount(0);
  }
  await expect(sam.page.getByRole('button', { name: 'Practice again' })).toBeVisible();
  await expect(mike.page.getByRole('button', { name: 'Practice again' })).toHaveCount(0);
  await expectNoAxeViolations(sam.page);

  // The partner comes back to the game from the menu, but can't start one of their own.
  await mike.page.getByRole('button', { name: 'Done' }).click();
  await mike.page.getByRole('button', { name: 'Menu' }).click();
  await mike.page.getByRole('button', { name: 'Practice game' }).click();
  await expect(mike.page.getByRole('heading', { level: 1, name: 'Practice' })).toBeFocused();
  await expect(mike.page.getByRole('button', { name: 'With Sam' })).toBeVisible();
  await expect(mike.page.getByRole('button', { name: 'Start a practice game' })).toHaveCount(0);
  await expectNoAxeViolations(mike.page);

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
  await expect(sam.page.getByRole('button', { name: 'With Mike' })).toBeVisible();
  await expect(sam.page.getByRole('button', { name: 'Start a practice game' })).toHaveCount(0);

  await sam.close();
  await mike.close();
  await cy.close();
});
