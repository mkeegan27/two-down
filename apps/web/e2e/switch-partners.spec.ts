import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  addDays,
  newGame,
  viewFor,
  type Puzzle,
  type PlayerView,
  type TeamInfo,
} from '@two-down/game';
import { playedBefore, SAMPLE } from './sample';

/** Picking another partner on the start screen: one card, which opens up to fit what each one has. */

const SAM: TeamInfo = {
  id: 'sam',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: null,
  shortCode: null,
};
const ALEX: TeamInfo = { ...SAM, id: 'alex', names: { 1: 'Alex', 2: 'Maya' } };

/** The sample game just begun, with `firstSeat` to move. This phone is seat 2. */
function begun(firstSeat: 1 | 2): PlayerView {
  const words = [SAMPLE.words[0], SAMPLE.words[1]] as unknown as Puzzle['words'];
  return viewFor(newGame({ words }, { firstSeat, maxTurns: null }), 2);
}

/** Maya's start screen, with a game from yesterday to finish with Alex and none with Sam. */
async function openStart(page: Page, yesterdays: PlayerView) {
  let answer: (() => void) | undefined;
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await playedBefore(page);
  await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
  await page.route('**/api/teams', (route) => route.fulfill({ json: [SAM, ALEX] }));
  await page.route('**/api/team/today?*', async (route) => {
    const alexs = route.request().url().includes('team=alex');
    if (alexs) await asked;
    await route.fulfill({
      json: {
        date: SAMPLE.date,
        daily: true,
        view: null,
        yesterday: alexs ? { date: addDays(SAMPLE.date, -1), view: yesterdays } : null,
        extra: null,
      },
    });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Not started' })).toBeVisible();
  return {
    answer: () => {
      answer?.();
    },
  };
}

const card = (page: Page) => page.getByRole('region').filter({ hasText: 'Playing with' });
const top = async (what: Locator) => (await what.boundingBox())?.y;

test('opens the card up for yesterday’s game, and nothing above it moves', async ({ page }) => {
  const server = await openStart(page, begun(2));
  const sections = await page.locator('main > section').count();
  const chip = page.getByRole('radio', { name: 'Alex' });
  const play = page.locator('.today-card .button--primary');
  const before = [await top(card(page)), await top(chip), await top(play)];
  const height = (await card(page).boundingBox())?.height ?? 0;
  const yesterdays = card(page).getByRole('button', { name: 'Finish yesterday’s game' });
  await expect(yesterdays).toHaveCount(0);

  await chip.check();
  await expect(play).toHaveText('Play with Alex');
  server.answer();
  await expect(yesterdays).toBeVisible();
  await expect
    .poll(async () => (await card(page).boundingBox())?.height)
    .toBeGreaterThan(height + 40);
  expect([await top(card(page)), await top(chip), await top(play)]).toEqual(before);
  await expect(page.locator('main > section')).toHaveCount(sections);

  // Back to Sam, and it closes to the size it was.
  await page.getByRole('radio', { name: 'Sam' }).check();
  await expect(yesterdays).toHaveCount(0);
  await expect.poll(async () => (await card(page).boundingBox())?.height).toBe(height);
});

test('asks for a partner’s game once when they’re picked', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/team/today') asked.push(url.searchParams.get('team') ?? '');
  });
  const server = await openStart(page, begun(2));
  server.answer();
  asked.length = 0;
  await page.getByRole('radio', { name: 'Alex' }).check();
  await expect(card(page).getByRole('button', { name: 'Finish yesterday’s game' })).toBeVisible();
  expect(asked).toEqual(['alex']);
});

test('says when yesterday’s game is waiting for the partner', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const server = await openStart(page, begun(1));
  server.answer();
  await page.getByRole('radio', { name: 'Alex' }).check();
  await expect(card(page).getByRole('button', { name: 'See yesterday’s game' })).toBeVisible();
  await page.getByRole('radio', { name: 'Sam' }).check();
  await expect(page.getByRole('button', { name: /yesterday’s game$/ })).toHaveCount(0);
});

test('keeps the start screen still when the turn changes, with one partner', async ({ page }) => {
  let view = begun(2);
  await playedBefore(page);
  // A phone that has cleared a word in Down to one.
  await page.addInitScript(() => {
    localStorage.setItem(
      '2down:down-to-one',
      JSON.stringify({
        version: 1,
        words: [{ id: '1', word: 'dolphin', bests: [['hold']] }],
        next: { id: '2', word: 'harvest' },
      }),
    );
  });
  await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
  await page.route('**/api/teams', (route) => route.fulfill({ json: [SAM] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: { date: SAMPLE.date, daily: true, view, yesterday: null, extra: null },
    }),
  );
  const under = page.getByRole('button', { name: 'Play on one phone' });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'You go first' })).toBeVisible();
  const before = await top(under);

  view = begun(1);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sam goes first' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'See your game' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Down to one' })).toBeVisible();
  await expect.poll(() => top(under)).toBe(before);
});
