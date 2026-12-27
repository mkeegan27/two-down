import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays, teamStats, type PastGame, type TeamInfo } from '@two-down/game';
import { finishedGame, opened, playedBefore, SAMPLE, settle } from './sample';

/** The list of every game a pair has finished, as Maya sees hers with Sam. */

const TEAM: TeamInfo = {
  id: 'sample',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: null,
  shortCode: null,
};
const RECENT = [
  finishedGame(SAMPLE.date, ['jacket', 'wooden'], 7, { extra: 2 }),
  finishedGame(SAMPLE.date, ['dolphin', 'harvest'], 3),
  finishedGame('2026-12-17', ['founder', 'content'], 7, { revealed: true }),
  // The longest words there are, for the narrowest phone.
  ...[2, 3, 4, 5, 6].map((n) =>
    finishedGame(addDays(SAMPLE.date, -n), ['countess', 'relative'], 10),
  ),
];
const LAST = '2026-12-12';
const OLDER = [finishedGame('2025-12-30', ['trustee', 'freedom'], 5)];

const card = (page: Page, name: RegExp) => page.getByRole('button', { name });

/** The start screen, with a server that answers the list with `games`, or with whatever `answer` does. */
async function openHome(
  page: Page,
  answer: (after: string | null) => Promise<{ games: PastGame[]; more: string | null } | null>,
) {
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
  await page.route('**/api/team/games?*', async (route) => {
    const json = await answer(new URL(route.request().url()).searchParams.get('after'));
    await (json ? route.fulfill({ json }) : route.abort());
  });
  await page.goto('/');
}

const openList = (page: Page) => page.getByRole('button', { name: 'Your games' }).click();

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

test('lists every game with its words, and opens one and comes back to the same place', async ({
  page,
}) => {
  await openHome(page, (after) =>
    Promise.resolve(after === LAST ? { games: OLDER, more: null } : { games: RECENT, more: LAST }),
  );
  await openList(page);
  await opened(page, 'You & Sam');
  await expect(page.locator('.game-card')).toHaveCount(RECENT.length);
  await expect(page.locator('.game-card').first()).toHaveAccessibleName(
    'Today, extra game. Your word: WOODEN. Sam’s word: JACKET. 7 turns.',
  );
  await expect(card(page, /^Thu, Dec 17/)).toHaveAccessibleName(
    'Thu, Dec 17. Your word: CONTENT, not solved. Sam’s word: FOUNDER. Revealed.',
  );
  // The next game is a tap away, without going back for it.
  await expect(
    page.getByRole('button', { name: /^(Play (again )?with Sam|See your game)$/ }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  // Older ones join the end, and focus goes to the first of them.
  await page.getByRole('button', { name: 'Show older games' }).click();
  const oldest = card(page, /^Tue, Dec 30, 2025/);
  await expect(oldest).toBeFocused();
  await expect(page.getByRole('button', { name: 'Show older games' })).toHaveCount(0);

  await oldest.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(0);
  await oldest.click();
  await opened(page, 'Solved together');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.getByText('5 of 9 turns.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Turn by turn' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await opened(page, 'You & Sam');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);

  // The full stats are one tap further, and come back here too.
  await page.getByRole('button', { name: 'All stats' }).click();
  await opened(page, 'Stats');
  await page.getByRole('button', { name: 'Back' }).click();
  await opened(page, 'You & Sam');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeFocused();
});

test('an extra game has no share card, and an invite’s game does', async ({ page }) => {
  const games = [
    finishedGame(SAMPLE.date, ['jacket', 'wooden'], 7, { extra: 2 }),
    finishedGame(SAMPLE.date, ['helmet', 'profit'], 4, { extra: 1, invite: true }),
  ];
  await openHome(page, () => Promise.resolve({ games, more: null }));
  await openList(page);
  await card(page, /^Today, extra game/).click();
  await opened(page, 'Solved together');
  await expect(page.getByText('Today · Extra game')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Share your result' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await card(page, /^Today\./).click();
  await opened(page, 'Solved together');
  await expect(page.getByRole('region', { name: 'Share your result' })).toBeVisible();
});

for (const width of [320, 412]) {
  test(`cards hold their place while they load, ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await openHome(page, async () => {
      await answered;
      return { games: RECENT, more: null };
    });
    await openList(page);
    await expect(page.locator('main')).toHaveAttribute('aria-busy', 'true');
    const third = page.locator('.game-card').nth(2);
    // A block for the day and the turns, and one for each letter.
    await expect(third.locator('.blank--on')).toHaveCount(16);
    await settle(page);
    const before = await third.boundingBox();

    answer();
    await expect(third).toBeEnabled();
    await expect(page.locator('.blank--on')).toHaveCount(0);
    // No game shows before its blocks lift, the ones that had no place held for them either.
    for (const box of await page.locator('.game-card').all()) {
      expect(await box.locator('.blank:not(.blank--off)').count()).toBe(0);
    }
    expect(await third.boundingBox()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const box of await page.locator('.game-card').all()) {
      expect(await box.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });
}

test('adds a game that finished while the phone was away', async ({ page }) => {
  // The server's pages are a fixed length, so a new game moves the oldest to the next one.
  const before = RECENT.slice(1);
  const after = RECENT.slice(0, before.length);
  let games = before;
  let offline = false;
  await openHome(page, (from) => {
    if (offline) return Promise.resolve(null);
    if (from !== null) return Promise.resolve({ games: OLDER, more: null });
    return Promise.resolve({ games, more: games.at(-1)?.id ?? null });
  });
  /** As when the app is opened again, with the list still on screen. */
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await openList(page);
  await page.getByRole('button', { name: 'Show older games' }).click();
  const cards = page.locator('.game-card');
  await expect(cards).toHaveCount(before.length + OLDER.length);
  const first = card(page, /^Today\./);
  await first.focus();

  games = after;
  await comeBack();
  // Every game once, the new one on top, the older ones still there, and focus where it was.
  await expect(cards).toHaveCount(RECENT.length + OLDER.length);
  await expect(cards.first()).toHaveAccessibleName(/^Today, extra game\./);
  await expect(first).toBeFocused();
  await expect(page.getByRole('button', { name: 'Show older games' })).toHaveCount(0);

  // With no connection, what's there stays.
  offline = true;
  const failed = page.waitForEvent('requestfailed', (r) => r.url().includes('/api/team/games'));
  await comeBack();
  await failed;
  await expect(cards).toHaveCount(RECENT.length + OLDER.length);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('opens on the games it showed last time, and asks only for new ones', async ({ page }) => {
  await openHome(page, () => Promise.resolve({ games: RECENT, more: null }));
  await openList(page);
  await expect(page.locator('.game-card')).toHaveCount(RECENT.length);

  // The next time, even with no answer, and nothing to wait for or apologize for.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({ status: 429, json: { error: 'Too many requests. Wait a minute.' } }),
  );
  const asked = page.waitForResponse('**/api/team/games?*');
  await openList(page);
  const have = new URL((await asked).url()).searchParams.get('have');
  expect(have).toBe(RECENT.map((g) => g.id).join());
  await expect(page.locator('.game-card')).toHaveCount(RECENT.length);
  await expect(page.locator('.games-list .blank--on')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);

  // A finished game it already has comes back without its words.
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({ json: { games: RECENT.map((g) => ({ ...g, view: undefined })), more: null } }),
  );
  await page.reload();
  const answered = page.waitForResponse('**/api/team/games?*');
  await openList(page);
  await answered;
  await expect(page.locator('.game-card').first()).toHaveAccessibleName(/WOODEN/);
  await expect(page.locator('.game-card')).toHaveCount(RECENT.length);
});

test('says to wait after too many tries, and still shows the numbers', async ({ page }) => {
  await openHome(page, () => Promise.resolve(null));
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({ status: 429, json: { error: 'Too many requests. Wait a minute.' } }),
  );
  await openList(page);
  await expect(page.getByRole('alert')).toHaveText(
    'Couldn’t load your games. That was a lot of tries. Wait a minute, then try again.',
  );
  await expect(page.getByText('Best streak')).toBeVisible();
});

test('says so when there are no games yet, or they can’t be loaded', async ({ page }) => {
  let offline = true;
  await openHome(page, () => Promise.resolve(offline ? null : { games: [], more: null }));
  await openList(page);
  await expect(page.getByRole('alert')).toHaveText(
    'Couldn’t load your games. Check your connection and try again.',
  );
  offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Finish a game together and it’ll show up here.')).toBeVisible();
});

test('keeps the list when older games can’t be loaded', async ({ page }) => {
  await openHome(page, (after) => Promise.resolve(after ? null : { games: RECENT, more: LAST }));
  await openList(page);
  await page.getByRole('button', { name: 'Show older games' }).click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t load older games.');
  await expect(page.locator('.game-card')).toHaveCount(RECENT.length);
  await expect(page.getByRole('button', { name: 'Show older games' })).toBeEnabled();
});

test('an invite can be backed out of by someone who already plays, and still works after', async ({
  page,
}) => {
  await openHome(page, () => Promise.resolve({ games: [], more: null }));
  await page.route('**/api/join/*', (route) =>
    route.fulfill({ json: { from: 'Alex', name: null } }),
  );
  await page.goto('/join/sample.invite');
  await opened(page, 'Alex invited you');
  await expectNoAxeViolations(page);
  await expect(page.getByRole('button', { name: 'How to play' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await opened(page, '2 Down');
  await expect(page).toHaveURL('/');
  await page.goto('/join/sample.invite');
  await opened(page, 'Alex invited you');
});

test('a new friend’s invite has no way back, and none appears while they join', async ({
  page,
}) => {
  await page.route('**/api/join/*', (route) =>
    route.fulfill({ json: { from: 'Sam', name: null } }),
  );
  const names = { 1: 'Sam', 2: 'Maya' };
  await page.route('**/api/join', (route) =>
    route.fulfill({
      json: {
        id: 'sample',
        seat: 2,
        names,
        today: SAMPLE.date,
        hasPuzzle: true,
        invite: null,
        shortCode: null,
      },
    }),
  );
  // The game never opens, so the form stays up.
  await page.routeWebSocket(/\/api\/room/, () => undefined);
  await page.goto('/join/sample.invite');
  await opened(page, 'Sam invited you');
  // The game is new to them, so they can see how it's played before they join, and lose nothing.
  await page.getByLabel('Your name').fill('Maya');
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('dialog', { name: 'How to play' }).getByLabel('Close').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Your name')).toHaveValue('Maya');
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Sam invited you' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
});
