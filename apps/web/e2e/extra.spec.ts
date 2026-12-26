import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import {
  puzzleFor,
  type PlayerView,
  type PuzzleList,
  type ServerMessage,
  type TeamInfo,
} from '@two-down/game';
import { PRACTICE_ADMIN_TOKEN } from '../playwright.config.ts';
import { knowsTurns, opened, playedBefore, WIN } from './sample';

/**
 * Playing again, end to end on the real Worker: once a pair has finished the
 * day's game, the start screen offers another, both phones land in it, and it leaves the day's game and the stats
 * alone. The server picks the puzzle, so the test reads the words each phone
 * is allowed to see from what the server sent it.
 */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const dictionary = readFileSync(new URL('../../../data/dictionary.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean);
const samples = JSON.parse(
  readFileSync(new URL('../../../data/puzzles.json', import.meta.url), 'utf8'),
) as PuzzleList;
/** The day's words, Sam's first. The teams here start in UTC. */
const [samsDaily, mayasDaily] =
  puzzleFor(samples, new Date().toISOString().slice(0, 10))?.words ?? [];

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

/** Sam starts a team and Maya joins it with the link, which opens today's game. */
async function pairUp(sam: Page, maya: Page) {
  // Maya has played before, so her first turn isn't guided.
  await playedBefore(maya);
  await sam.goto('/');
  await sam.getByRole('button', { name: 'Start a game with a friend' }).click();
  await sam.getByRole('button', { name: 'Just send a link' }).click();
  await opened(sam, 'Start a game with a friend');
  await sam.getByLabel('Your name').fill('Sam');
  await sam.getByRole('button', { name: 'Start a team' }).click();
  const link = (await sam.locator('.invite-link-url').textContent()) ?? '';
  await maya.goto(new URL(link).pathname);
  await opened(maya, 'Sam invited you');
  await maya.getByLabel('Your name').fill('Maya');
  await maya.getByRole('button', { name: 'Join Sam' }).click();
  await expect(maya.getByRole('main')).toHaveClass(/turn/);
}

/** Guesses `word` on this phone's turn. */
async function guess(page: Page, word: string) {
  await expect(page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

/** The pair solves the day's game, a guess each. Maya joined, so goes first. */
async function solveDays(sam: Page, maya: Page) {
  await guess(maya, mayasDaily?.word ?? '');
  await guess(sam, samsDaily?.word ?? '');
  for (const p of [sam, maya]) {
    await expect(p.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible({
      ...WIN,
    });
  }
}

test('a pair plays an extra game that leaves the daily alone', async ({ browser }, info) => {
  // Two games end to end take close to the usual 30 seconds on CI's WebKit.
  test.setTimeout(60_000);
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);

  await pairUp(sam.page, maya.page);
  await solveDays(sam.page, maya.page);

  // Maya starts it, so Maya goes first.
  await maya.page.goto('/');
  await expectNoAxeViolations(maya.page);
  await maya.page.getByRole('button', { name: 'Play again with Sam' }).click();
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeFocused();
  await expect(maya.page.locator('.top-bar-tag')).toHaveText('Extra game');
  await expectNoAxeViolations(maya.page);

  // What's being tried out survives closing the page.
  const view = maya.views.at(-1);
  expect(view?.lengths).toEqual({ 1: 6, 2: 6 });
  const samWord = view?.words[1] ?? '';
  const hint = hintFrom(view?.hand ?? [], samWord);
  await maya.page.keyboard.type(hint);
  await maya.page.reload();
  await expect(maya.page.getByText('Extra game, 6 letters each', { exact: true })).toBeVisible();

  // The day's results are still a tap away, and looking at them leaves the extra game going.
  await maya.page.getByRole('button', { name: 'See the daily' }).click();
  await opened(maya.page, 'Solved together');
  await expect(maya.page.getByText('Daily', { exact: true })).toBeVisible();
  await expect(maya.page.getByRole('region', { name: 'Share your result' })).toBeVisible();
  await expect(maya.page.getByText('Extra game', { exact: true })).toHaveCount(0);
  await maya.page.getByRole('button', { name: 'Back' }).click();
  await expect(maya.page.getByText('Extra game, 6 letters each', { exact: true })).toBeVisible();
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await maya.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();

  // Sam finds the same game waiting, rather than starting another.
  await sam.page.goto('/');
  await expect(sam.page.locator('.today-card')).toContainText('Your turn');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeFocused();
  const mayaWord = sam.views.at(-1)?.words[2] ?? '';
  await sam.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await sam.page.keyboard.type(samWord);
  await sam.page.keyboard.press('Enter');
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await maya.page.keyboard.type(mayaWord);
  await maya.page.keyboard.press('Enter');

  for (const p of [sam.page, maya.page]) {
    await expect(p.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible(WIN);
    await expect(p.getByText('Extra game', { exact: true })).toBeVisible();
    await expect(p.getByRole('region', { name: 'Share your result' })).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'All stats' })).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'Play again' })).toBeVisible();
  }
  await expectNoAxeViolations(sam.page);

  // Straight into the next one, from a link too.
  await sam.page.getByRole('button', { name: 'Play again' }).click();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeFocused();
  expect(sam.views.at(-1)?.words[2]).not.toBe(mayaWord);
  const teams = (await (await maya.page.request.get('/api/teams')).json()) as { id: string }[];
  const id = teams[0]?.id ?? '';
  await maya.page.goto(`/play/${id}?extra=2`);
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();
  await expect(maya.page.locator('.top-bar-tag')).toHaveText('Extra game');

  // Only the day's game is in the stats.
  const stats = await maya.page.request.get(`/api/team/stats?team=${id}`);
  expect(((await stats.json()) as { pair: { played: number } }).pair.played).toBe(1);
  await maya.page.goto('/');
  await expect(maya.page.getByRole('button', { name: 'Play with Sam' })).toBeVisible();

  // The list of games has both of the finished ones, and not the one that's going.
  await maya.page.getByRole('button', { name: 'Your games' }).click();
  await opened(maya.page, 'You & Sam');
  const cards = maya.page.locator('.game-card:enabled');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toHaveAccessibleName(
    `Today, extra game. Your word: ${mayaWord.toUpperCase()}. Sam’s word: ${samWord.toUpperCase()}. 3 turns.`,
  );
  await cards.nth(1).click();
  await opened(maya.page, 'Solved together');
  await expect(maya.page.getByText('Today · Daily')).toBeVisible();
  await expect(maya.page.getByRole('region', { name: 'Share your result' })).toBeVisible();
  await expect(maya.page.getByText('2 of 9 turns.')).toBeVisible();

  // Both took a turn, so metrics has them as two people who've tried one.
  const link2 = await maya.page.request.get('/api/metrics/link', {
    headers: { authorization: `Bearer ${PRACTICE_ADMIN_TOKEN}` },
  });
  const { path } = (await link2.json()) as { path: string };
  await maya.page.goto(path);
  const tried = maya.page
    .locator('dl > div')
    .filter({ has: maya.page.locator('dt', { hasText: 'Tried one' }) })
    .locator('.value');
  // Other tests may share the Worker, so at least these two.
  await expect
    .poll(async () => {
      await maya.page.reload();
      return Number(await tried.textContent());
    })
    .toBeGreaterThanOrEqual(2);

  await sam.close();
  await maya.close();
});

test('keeps a partner’s name on the results when they leave, and offers to invite them back', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await pairUp(sam.page, maya.page);
  await solveDays(sam.page, maya.page);
  await expect(sam.page.getByRole('button', { name: 'Play again' })).toBeVisible();

  const [team] = (await (await maya.page.request.get('/api/teams')).json()) as { id: string }[];
  expect((await maya.page.request.post(`/api/team/leave?team=${team?.id ?? ''}`)).status()).toBe(
    204,
  );

  const left = sam.page.getByRole('region', { name: 'Maya left the team' });
  await expect(left).toBeVisible();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible();
  await expect(sam.page.getByText('Maya’s word')).toBeVisible();
  await expect(sam.page.getByText('Player 2')).toHaveCount(0);
  await expect(sam.page.getByText(/first tomorrow$/)).toHaveCount(0);
  await expect(sam.page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  await expectNoAxeViolations(sam.page);

  // The start screen has nothing to play without her either.
  await left.getByRole('button', { name: 'Invite Maya back' }).click();
  await opened(sam.page, 'Invite your partner');
  await sam.page.getByRole('button', { name: 'Back' }).click();
  await expect(sam.page.getByRole('button', { name: 'Invite your partner' })).toBeVisible();
  await expect(sam.page.getByRole('button', { name: /^Play again/ })).toHaveCount(0);
  await sam.page.getByRole('button', { name: 'Invite your partner' }).click();
  await opened(sam.page, 'Invite your partner');
  await sam.page.getByRole('button', { name: 'Make a new link' }).click();
  // A new link brings her back to the same results, with everything that was there before.
  const link = (await sam.page.locator('.invite-link-url').textContent()) ?? '';
  const code = new URL(link).pathname.split('/').pop();
  const joined = await maya.page.request.post('/api/join', { data: { code, name: 'Maya' } });
  expect(joined.status()).toBe(200);
  await opened(sam.page, 'Solved together');
  await expect(left).toHaveCount(0);
  await expect(sam.page.getByRole('button', { name: 'Play again' })).toBeVisible();

  await sam.close();
  await maya.close();
});

test('says a partner left when an extra game can’t start without them', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await pairUp(sam.page, maya.page);
  await solveDays(sam.page, maya.page);
  // Opened afresh, the start screen isn't in the game's room, so it doesn't hear that she left.
  await sam.page.goto('/');
  const again = sam.page.getByRole('button', { name: 'Play again with Maya' });
  await expect(again).toBeVisible();

  const [team] = (await (await maya.page.request.get('/api/teams')).json()) as { id: string }[];
  await maya.page.request.post(`/api/team/leave?team=${team?.id ?? ''}`);
  await again.click();
  await expect(sam.page.getByRole('alert')).toHaveText('Maya left the team.');

  await sam.close();
  await maya.close();
});

test('an extra game the partner wins is there to see from the start screen', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await pairUp(sam.page, maya.page);
  await solveDays(sam.page, maya.page);

  await maya.page.goto('/');
  await maya.page.getByRole('button', { name: 'Play again with Sam' }).click();
  await opened(maya.page, 'Your turn');
  const samWord = maya.views.at(-1)?.words[1] ?? '';
  const hint = hintFrom(maya.views.at(-1)?.hand ?? [], samWord);
  await maya.page.keyboard.type(hint);
  await maya.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();

  // Sam gets their word, then goes back to the start screen.
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(sam.page, 'Your turn');
  const mayaWord = sam.views.at(-1)?.words[2] ?? '';
  await sam.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await sam.page.keyboard.type(samWord);
  await sam.page.keyboard.press('Enter');
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await sam.page.goto('/');
  await expect(sam.page.locator('.today-card')).toContainText('Maya’s turn');

  // Maya wins it while Sam's start screen still says it's going.
  await maya.page.keyboard.type(mayaWord);
  await maya.page.keyboard.press('Enter');
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible(
    WIN,
  );

  // Sam's button opens the win, not a new game.
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await expect(sam.page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible();
  await expect(sam.page.getByText('Extra game', { exact: true })).toBeVisible();

  // From there, the next one is new.
  await sam.page.getByRole('button', { name: 'Play again' }).click();
  await opened(sam.page, 'Your turn');
  expect(sam.views.at(-1)?.words[2]).not.toBe(mayaWord);

  await sam.close();
  await maya.close();
});

/** Opens the start screen as Maya, with today's game with Sam going or solved. */
async function openStart(page: Page, status: PlayerView['status'], extra: TeamInfo['extra']) {
  const team: TeamInfo = {
    id: 'AAAAAAAAAAAAAAAA',
    seat: 2,
    names: { 1: 'Sam', 2: 'Maya' },
    today: '2026-12-18',
    hasPuzzle: true,
    invite: null,
    shortCode: null,
    ...(extra && { extra }),
  };
  const won = status === 'won';
  const view: PlayerView = {
    seat: 2,
    firstSeat: 1,
    maxTurns: null,
    lengths: { 1: 7, 2: 7 },
    words: { 1: 'dolphin', 2: won ? 'harvest' : null },
    hand: Array.from('dolphinears'),
    turns: [],
    status,
    solved: { 1: won, 2: won },
    gaveUp: false,
  };
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await playedBefore(page);
  await page.route('**/api/teams', (route) => route.fulfill({ json: [team] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({ json: { date: team.today, view, yesterday: null, extra: null } }),
  );
  const loaded = page.waitForResponse('**/api/team/today?*');
  await page.goto('/');
  await loaded;
}

const mainButton = (page: Page) => page.locator('.button--big');

test('the start screen offers to play again once today’s is solved', async ({ page }) => {
  await openStart(page, 'won', { open: null, left: 5 });
  await expect(mainButton(page)).toHaveText('Play again with Sam');
  await expect(page.getByRole('button', { name: 'See the daily' })).toBeVisible();
  await expectNoAxeViolations(page);
});

test('the start screen goes back to the game that’s going', async ({ page }) => {
  await openStart(page, 'won', { open: 2, left: 3 });
  await expect(mainButton(page)).toHaveText('Play with Sam');
  await expect(page.getByRole('button', { name: 'See the daily' })).toBeVisible();
  await expectNoAxeViolations(page);
});

test('today’s game is the only one offered until it’s over', async ({ page }) => {
  await openStart(page, 'playing', { open: null, left: 5 });
  await expect(page.getByRole('heading', { name: 'Sam goes first' })).toBeVisible();
  await expect(mainButton(page)).toHaveText('Play with Sam');
  await expect(page.getByRole('button', { name: /again/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'See the daily' })).toHaveCount(0);
});

test('the start screen goes back to today’s game once there are no more to play', async ({
  page,
}) => {
  await openStart(page, 'won', { open: null, left: 0 });
  await expect(mainButton(page)).toHaveText('See the daily');
});
