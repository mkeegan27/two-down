import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays, teamStats, type GameSummary, type TeamInfo } from '@two-down/game';
import { playedBefore, SAMPLE, settle } from './sample';

/** The graph of turns to solve, as Maya sees hers across from Sam's. */

const TEAM: TeamInfo = {
  id: 'sample',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: null,
  shortCode: null,
};

/** One game for each pair of turns: the one Maya solved on, then Sam's. */
const games = (solves: (readonly [number, number])[]): GameSummary[] =>
  solves.map(([maya, sam], i) => ({
    date: addDays(SAMPLE.date, i - solves.length + 1),
    result: 'won',
    turns: Math.max(maya, sam),
    solvedOn: { 1: sam, 2: maya },
    misses: { 1: 0, 2: 0 },
    hints: { 1: 2, 2: 2 },
    best: null,
  }));

const times = (n: number, maya: number, sam: number) =>
  Array.from({ length: n }, () => [maya, sam] as const);

async function openStats(page: Page, solves: (readonly [number, number])[]) {
  await playedBefore(page);
  await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
  await page.route('**/api/teams', (route) => route.fulfill({ json: [TEAM] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: { date: SAMPLE.date, daily: true, view: null, yesterday: null, extra: null },
    }),
  );
  await page.route('**/api/team/stats?*', (route) =>
    route.fulfill({ json: { ...teamStats(games(solves), SAMPLE.date), bestHint: null } }),
  );
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({ json: { games: [], more: null } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Your games' }).click();
  await page.getByRole('button', { name: 'All stats' }).click();
  await expect(page.getByRole('list', { name: 'Turns to solve' })).toBeVisible();
  await settle(page);
}

const row = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a tap shows a turn’s counts, one row at a time', async ({ page }) => {
  await openStats(page, [...times(2, 5, 6), [12, 5]]);
  await expect(page.locator('.turn-chart-block')).toHaveCount(6);

  const five = row(page, 'Turn 5: you 2, Sam 1');
  const counts = five.locator('.turn-chart-count');
  await expect(counts.first()).toHaveCSS('opacity', '0');
  await five.tap();
  await expect(five).toHaveAttribute('aria-pressed', 'true');
  await expect(counts).toHaveText(['2', '1']);
  await expect(counts.first()).toHaveCSS('opacity', '1');

  // Any solve past the 9 turns shares the last row.
  const last = row(page, 'Turn 10+: you 1, Sam 0');
  await last.tap();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(five).toHaveAttribute('aria-pressed', 'false');
  await last.tap();
  await expect(last).toHaveAttribute('aria-pressed', 'false');

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
});

for (const [size, most] of [
  ['one game', 1],
  ['the most tiles a row holds', 15],
  ['the first game too many for tiles', 16],
  ['hundreds of games', 400],
] as const) {
  test(`fits the narrowest phone after ${size}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openStats(page, times(most, 5, 6));
    const mine = row(page, `Turn 5: you ${most}, Sam 0`);
    const theirs = row(page, `Turn 6: you 0, Sam ${most}`);
    await expect(mine.locator('.turn-chart-block')).toHaveCount(most > 15 ? 1 : most);

    for (const [turn, side] of [
      [mine, 'first'],
      [theirs, 'last'],
    ] as const) {
      const label = await turn.locator('.turn-chart-label').boundingBox();
      const bar = await turn.locator('.turn-chart-bar').boundingBox();
      const count = await turn.locator('.turn-chart-count')[side]().boundingBox();
      if (!label || !bar || !count) throw new Error('a part of the row is missing');
      const [left, middle, right] = side === 'first' ? [count, bar, label] : [label, bar, count];
      expect(left.x).toBeGreaterThanOrEqual(0);
      expect(middle.x).toBeGreaterThanOrEqual(left.x + left.width);
      expect(right.x).toBeGreaterThanOrEqual(middle.x + middle.width);
      expect(right.x + right.width).toBeLessThanOrEqual(320);
      // Wide enough to see, however many share the row.
      const block = await turn.locator('.turn-chart-block').first().boundingBox();
      expect(block?.width).toBeGreaterThan(3);
    }
  });
}
