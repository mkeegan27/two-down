import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { PlayerView, TeamInfo } from '@two-down/game';
import { playedBefore } from './sample';

/**
 * The email sign-up, for a pair who've played every extra game. The
 * sign-up route is stood in for here, so no test ever reaches Kit; the
 * Worker's side is covered in apps/server/src/updates.test.ts.
 */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const TEAM: TeamInfo = {
  id: 'AAAAAAAAAAAAAAAA',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: '2026-12-18',
  hasPuzzle: true,
  invite: null,
  shortCode: null,
  extra: { open: null, left: 0 },
};

/** Today's game with Sam, solved. */
const SOLVED: PlayerView = {
  seat: 2,
  firstSeat: 1,
  maxTurns: null,
  lengths: { 1: 7, 2: 7 },
  words: { 1: 'dolphin', 2: 'harvest' },
  hand: Array.from('dolphinears'),
  turns: [
    { kind: 'guess', seat: 1, guess: 'dolphin', correct: true },
    { kind: 'guess', seat: 2, guess: 'harvest', correct: true },
  ],
  status: 'won',
  solved: { 1: true, 2: true },
  gaveUp: false,
};

/** Opens the start screen as Maya, with every extra game played. */
async function openStart(page: Page, extra = TEAM.extra) {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await playedBefore(page);
  await page.route('**/api/teams', (route) => route.fulfill({ json: [{ ...TEAM, extra }] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: { date: TEAM.today, daily: true, view: SOLVED, yesterday: null, extra: null },
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Solved in 2 turns' })).toBeVisible();
}

/** Answers sign-ups with each status in turn, and records what was sent. */
async function takeSignUps(page: Page, ...statuses: number[]) {
  const sent: unknown[] = [];
  await page.route('**/api/updates', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { open: true } });
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: statuses.shift() ?? 200, json: {} });
  });
  return sent;
}

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

const wantMore = (page: Page) => page.getByRole('button', { name: 'Want more?' });

test('signs up for updates, after a typo and a failure', async ({ page }) => {
  const sent = await takeSignUps(page, 400, 502, 200);
  await openStart(page);
  await wantMore(page).click();
  const sheet = page.getByRole('dialog', { name: 'Can’t get enough?' });
  await expect(sheet).toContainText('you can unsubscribe any time');
  await expect(sheet.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  await expectNoAxeViolations(page);

  const submit = page.getByRole('button', { name: 'Notify me' });
  await page.getByLabel('Email').fill('sam@example');
  await submit.click();
  await expect(sheet.getByRole('alert')).toContainText('doesn’t look like an email address');
  await expectNoAxeViolations(page);
  await page.getByLabel('Email').fill('sam@example.com');
  await submit.click();
  await expect(sheet.getByRole('alert')).toContainText('Couldn’t sign you up. Try again.');
  await submit.click();

  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeFocused();
  await expect(page.getByRole('dialog')).toContainText('sam@example.com');
  await expectNoAxeViolations(page);
  expect(sent).toEqual([
    { email: 'sam@example' },
    { email: 'sam@example.com' },
    { email: 'sam@example.com' },
  ]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(wantMore(page)).toBeFocused();
});

test('doesn’t offer it while there are extra games left', async ({ page }) => {
  await takeSignUps(page);
  await openStart(page, { open: null, left: 1 });
  await expect(page.getByRole('button', { name: 'Play again with Sam' })).toBeVisible();
  await expect(wantMore(page)).toHaveCount(0);
});

test('doesn’t offer it on a site that isn’t taking sign-ups', async ({ page }) => {
  // The real Worker, which has no Kit key here.
  const answered = page.waitForResponse('**/api/updates');
  await openStart(page);
  expect(await (await answered).json()).toEqual({ open: false });
  const refused = await page.request.post('/api/updates', { data: { email: 'sam@example.com' } });
  expect(refused.status()).toBe(404);
  await expect(page.getByText('You’ve played them all.')).toBeVisible();
  await expect(wantMore(page)).toHaveCount(0);
});

test('opens privacy from the sign-up, and comes back', async ({ page }) => {
  await takeSignUps(page);
  await openStart(page);
  await wantMore(page).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(wantMore(page)).toBeVisible();
});
