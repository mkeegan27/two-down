import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { PartyReply, PartyView } from '@two-down/game/party';
import { opened } from './sample';

/**
 * The hint party, a prototype in the lab, on the real Worker: three phones
 * play a round, one drops out, and robots fill in. The server picks the word,
 * so the test reads it from what a hinter's phone was sent.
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
  });
  const page = await context.newPage();
  const views: PartyView[] = [];
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      const reply = JSON.parse(String(frame.payload)) as PartyReply;
      if (reply.type === 'view') views.push(reply.view);
    });
  });
  return { page, views, round: () => views.at(-1)?.round, close: () => context.close() };
}

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** Real words of `length` letters spelled from the tiles, leaving out the secret's own letters in a row. */
function hintsFrom(hand: readonly string[], length: number): string[] {
  return dictionary.filter((w) => {
    if (w.length !== length) return false;
    const left = [...hand];
    return Array.from(w).every((letter) => {
      const i = left.indexOf(letter);
      if (i >= 0) left.splice(i, 1);
      return i >= 0;
    });
  });
}

async function start(page: Page, name: string): Promise<string> {
  await page.goto('/lab/party');
  await opened(page, 'Hint party');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Start a party' }).click();
  await opened(page, 'Your hint party');
  return new URL(page.url()).pathname;
}

async function join(page: Page, path: string, name: string) {
  await page.goto(path);
  await opened(page, 'Join the hint party');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await opened(page, 'Your hint party');
}

async function play(page: Page, word: string) {
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

test('three phones play a round, and matching hints cancel', async ({ browser }, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  const jo = await phone(browser, info);

  const path = await start(sam.page, 'Sam');
  await expect(sam.page.getByRole('button', { name: 'Start' })).toBeDisabled();
  await join(maya.page, path, 'Maya');
  // Back keeps Maya's place: the link goes straight in, still as her.
  await maya.page.getByRole('button', { name: 'Back' }).click();
  await opened(maya.page, 'Hint party');
  await maya.page.goto(path);
  await opened(maya.page, 'Your hint party');
  await join(jo.page, path, 'Jo');
  await expectNoAxeViolations(sam.page);
  await sam.page.getByRole('button', { name: 'Start' }).click();

  await opened(sam.page, 'You’re guessing');
  await opened(maya.page, 'Give Sam a hint');
  await opened(jo.page, 'Give Sam a hint');
  await expectNoAxeViolations(sam.page);
  await expectNoAxeViolations(maya.page);

  const { word, hand } = maya.round() ?? {};
  if (!word || !hand) throw new Error('No word on Maya’s phone');
  const three = hintsFrom(hand, 3)[0] ?? '';
  const four = hintsFrom(hand, 4)[0] ?? '';
  await play(maya.page, four);
  await opened(maya.page, 'Your hint is in');
  await play(jo.page, three);

  // The shortest shows first, and Sam's phone has been sent nothing it shouldn't have.
  await opened(sam.page, 'What’s the word?');
  await expect(sam.page.getByText('Hint 1 of 2.')).toBeVisible();
  const seen = JSON.stringify(sam.views);
  expect(seen).toContain(`"${three}"`);
  for (const secret of [word, four]) expect(seen.includes(`"${secret}"`)).toBe(false);
  await opened(jo.page, 'Sam is guessing');
  await expect(jo.page.getByText('A point if this does it.')).toBeVisible();
  await expect(maya.page.getByText('is still to come.')).toBeVisible();
  await expectNoAxeViolations(sam.page);
  await expectNoAxeViolations(maya.page);

  // A miss brings on Maya's hint, and the next guess is right.
  await play(sam.page, dictionary.find((w) => w.length === word.length && w !== word) ?? '');
  await expect(sam.page.getByText('Hint 2 of 2.')).toBeVisible();
  await play(sam.page, word);
  await opened(sam.page, 'You got it');
  await opened(maya.page, 'Sam got it');
  await expect(jo.page.getByText('A point each for Sam and Maya.')).toBeVisible();
  await expectNoAxeViolations(jo.page);

  // Maya guesses next. Sam and Jo send the same hint, so there's nothing to show.
  await jo.page.getByRole('button', { name: 'Next round' }).click();
  await opened(maya.page, 'You’re guessing');
  await opened(sam.page, 'Give Maya a hint');
  await opened(jo.page, 'Give Maya a hint');
  const same = hintsFrom(sam.round()?.hand ?? [], 3)[0] ?? '';
  await play(sam.page, same);
  await opened(sam.page, 'Your hint is in');
  await play(jo.page, same);
  for (const { page } of [sam, maya, jo]) await opened(page, 'Every hint matched');

  // With only two phones left, the party can't go on until someone joins.
  await jo.close();
  await expect(sam.page.getByText('(away)')).toBeVisible();
  await sam.page.getByRole('button', { name: 'Next round' }).click();
  await expect(sam.page.getByRole('alert')).toHaveText('You need 3 players here to play.');
  await sam.close();
  await maya.close();
});

test('one person can play with robots', async ({ page }) => {
  await start(page, 'Sam');
  await page.getByRole('button', { name: 'Add a robot' }).click();
  await expect(page.getByText('(robot)')).toHaveCount(1);
  await page.getByRole('button', { name: 'Add a robot' }).click();
  await expect(page.getByText('(robot)')).toHaveCount(2);
  await page.getByRole('button', { name: 'Start' }).click();

  // The robots send their hints at once. Unless those match, Sam guesses.
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(/What’s the word\?|Every hint matched/);
  while ((await heading.textContent()) === 'What’s the word?') {
    // The next hint, or the end of the round: either way, the whole screen is read at once.
    const main = page.getByRole('main');
    const before = (await main.textContent()) ?? '';
    await page.getByRole('button', { name: /Next hint|Give up/ }).click();
    await expect(main).not.toHaveText(before);
  }

  // Then a robot guesses, on its own.
  await page.getByRole('button', { name: 'Next round' }).click();
  await opened(page, 'Give Bolt a hint');
  const tiles = page.getByRole('group', { name: 'Your tiles' }).locator('[data-key]');
  const hand = await tiles.evaluateAll((keys) =>
    keys.map((k) => (k as HTMLElement).dataset.key ?? '').filter((k) => /^[a-z]$/.test(k)),
  );
  await play(page, hintsFrom(hand, 4)[0] ?? '');
  await expect(page.getByRole('button', { name: 'Next round' })).toBeVisible({ timeout: 20_000 });
});

test('nothing in the app leads to the lab, and a wrong code says so', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.locator('a[href*="/lab"]')).toHaveCount(0);
  await page.goto('/lab/party/ZZZZ');
  await opened(page, 'This party is over');
});
