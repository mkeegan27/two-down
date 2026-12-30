import { devices, expect, test, type Page } from '@playwright/test';
import { teamStats, type TeamInfo } from '@two-down/game';
import { finishedGame, opened, playedBefore, realWord, SAMPLE, startBot } from './sample';

/**
 * The phone's own way back, a swipe or Android's back button, does what the
 * Back arrow does. The browser's back is the same to the page.
 */

const back = (page: Page) =>
  page.evaluate(() => {
    history.back();
  });
const arrow = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).click();
const atStart = (page: Page) => opened(page, '2 Down');
/** The history has caught up with the screen: this many entries can be gone back through. */
const steps = (page: Page, n: number) =>
  expect
    .poll(() => page.evaluate(() => (history.state as { steps?: number } | null)?.steps ?? 0))
    .toBe(n);

/** Gone if the page is loaded again. */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { stayed: true }));
const stayed = (page: Page) => page.evaluate(() => 'stayed' in window);

const TEAM: TeamInfo = {
  id: 'sample',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: null,
  shortCode: null,
};

test('goes back out of a game partway, which keeps, then out of the app', async ({ page }) => {
  await startBot(page);
  await page.goto('/');
  await mark(page);
  await page.getByRole('radio', { name: 'Bot' }).check();
  const play = page.getByRole('button', { name: /^(Play with Bot|See your game|Keep playing)/ });
  await play.click();
  const turn = page.getByRole('heading', { level: 1, name: /turn$/ });
  await expect(turn).toBeVisible();
  await steps(page, 1);
  await page.keyboard.type('har');
  await back(page);
  await atStart(page);
  await steps(page, 0);

  // In and out by the arrow leaves nothing extra to go back through.
  await play.click();
  await expect(turn).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play HAR' })).toBeVisible();
  await steps(page, 1);
  await arrow(page);
  await atStart(page);
  await steps(page, 0);
  expect(await stayed(page)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('puts a sheet away first, and leaves the game under it alone', async ({ page }) => {
  await startBot(page);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await steps(page, 1);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await steps(page, 2);
  await back(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: /turn$/ })).toBeVisible();
  await steps(page, 1);

  // Closed by its own button, it leaves nothing behind either.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'How to play' }).click();
  await steps(page, 2);
  await page.getByRole('button', { name: 'Close' }).click();
  await steps(page, 1);
  await back(page);
  await atStart(page);
});

test('goes back a screen at a time through a pair’s games', async ({ page }) => {
  await playedBefore(page);
  await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
  await page.route('**/api/teams', (route) => route.fulfill({ json: [TEAM] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: { date: SAMPLE.date, daily: true, view: null, yesterday: null, extra: null },
    }),
  );
  await page.route('**/api/team/stats?*', (route) =>
    route.fulfill({ json: { ...teamStats([], SAMPLE.date), bestHint: null } }),
  );
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({
      json: { games: [finishedGame(SAMPLE.date, ['dolphin', 'harvest'], 3)], more: null },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Your games' }).click();
  await opened(page, 'You & Sam');
  await page.locator('.game-card').click();
  await opened(page, 'Solved together');
  await steps(page, 2);
  await back(page);
  await opened(page, 'You & Sam');
  await page.getByRole('button', { name: 'All stats' }).click();
  await opened(page, 'Stats');
  await steps(page, 2);
  await back(page);
  await opened(page, 'You & Sam');
  await back(page);
  await atStart(page);

  // Forward has nothing to reopen here, so it stays put.
  await page.evaluate(() => {
    history.forward();
  });
  await steps(page, 0);
  await atStart(page);
});

test('goes back from sending a first hint to spelling it, then to the start', async ({ page }) => {
  await page.goto('/');
  const tiles = page.waitForResponse(/\/api\/opening$/);
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  const { view } = (await (await tiles).json()) as { view: { hand: string[] } };
  await opened(page, 'Start with a hint');
  const hint = await realWord(page, view.hand);
  await page.keyboard.type(hint);
  await page.keyboard.press('Enter');
  await opened(page, 'Now send it');
  await steps(page, 2);
  await back(page);
  await opened(page, 'Start with a hint');
  // Its letters are still on the rack.
  await expect(page.getByRole('button', { name: `Play ${hint.toUpperCase()}` })).toBeVisible();
  await back(page);
  await atStart(page);
});

test('an invited friend goes back to the invite, and on to where they came from', async ({
  browser,
  page,
}, info) => {
  await page.goto('/');
  const tiles = page.waitForResponse(/\/api\/opening$/);
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  const { view } = (await (await tiles).json()) as { view: { hand: string[] } };
  await opened(page, 'Start with a hint');
  await page.keyboard.type(await realWord(page, view.hand));
  await page.keyboard.press('Enter');
  await opened(page, 'Now send it');
  await page.getByLabel('Your name').fill('Sam');
  const made = page.waitForResponse((r) => r.url().endsWith('/api/team') && r.ok());
  await page.getByRole('button', { name: /^(Send to a friend|Copy the invite)$/ }).click();
  const { invite } = (await (await made).json()) as { invite: string };

  const context = await browser.newContext({
    ...devices[info.project.name === 'iphone' ? 'iPhone 15' : 'Pixel 7'],
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
  });
  const friend = await context.newPage();
  await friend.goto(`/join/${invite}`);
  const play = friend.getByRole('button', { name: 'Play with Sam' });
  await play.click();
  await opened(friend, 'Now give Sam a hint');
  await steps(friend, 1);
  await back(friend);
  await opened(friend, 'Sam left you a hint');
  await expect(friend).toHaveURL(`/join/${invite}`);

  // Joined, the link is behind them, not in the address or under Back.
  const turn = await friend.request.get(`/api/join/${invite}/turn`);
  const { hand } = ((await turn.json()) as { view: { hand: string[] } }).view;
  await play.click();
  await opened(friend, 'Now give Sam a hint');
  await friend.keyboard.type(await realWord(friend, hand));
  await friend.keyboard.press('Enter');
  await opened(friend, 'Send it to Sam');
  await friend.getByLabel('Your name').fill('Maya');
  await friend.getByRole('button', { name: /^Send/ }).click();
  await expect(friend.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();
  await steps(friend, 1);
  await back(friend);
  await atStart(friend);
  await expect(friend).toHaveURL('/');
  await friend.goBack();
  await expect(friend).toHaveURL('about:blank');
  await context.close();
});

test('goes back through Down to one as its arrows do, and home', async ({ page }) => {
  await playedBefore(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      '2down:down-to-one',
      JSON.stringify({
        version: 1,
        words: [{ id: '1', word: 'dolphin', bests: [['thread', 'phone'], ['another']] }],
        next: { id: '2', word: 'harvest' },
      }),
    );
  });
  await page.goto('/');
  await mark(page);
  await page.getByRole('button', { name: 'Your words' }).click();
  await opened(page, 'Your words');
  await page.getByRole('button', { name: /^DOLPHIN/ }).click();
  await expect(page).toHaveURL(/\/words\/1$/);
  await steps(page, 2);
  await back(page);
  await opened(page, 'Your words');
  await page.getByRole('button', { name: /^DOLPHIN/ }).click();
  await steps(page, 2);
  await arrow(page);
  await opened(page, 'Your words');
  await steps(page, 1);
  // The arrow's way back isn't undone by a swipe.
  await back(page);
  await atStart(page);
  await expect(page).toHaveURL('/');
  expect(await stayed(page)).toBe(true);
});

test('goes back one screen, even as that screen is still opening', async ({ page }) => {
  await page.goto('/');
  // Its dissolve takes a moment to start, and the last screen is on the page until it does.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (draw) =>
      start(async () => {
        await new Promise((done) => setTimeout(done, 300));
        if (typeof draw === 'function') await draw();
      });
  });
  const tiles = page.waitForResponse(/\/api\/opening$/);
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  const { view } = (await (await tiles).json()) as { view: { hand: string[] } };
  await opened(page, 'Start with a hint');
  await page.keyboard.type(await realWord(page, view.hand));
  await page.keyboard.press('Enter');
  await steps(page, 2);
  await expect(page.getByRole('heading', { name: 'Now send it' })).toHaveCount(0);
  await back(page);
  await steps(page, 1);
  await opened(page, 'Start with a hint');
});

test('reloading a page opened from a game still goes back once', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'About' }).click();
  await opened(page, 'About 2 Down');
  await page.reload();
  await opened(page, 'About 2 Down');
  await back(page);
  await atStart(page);
  await expect(page).toHaveURL('/');
});
