import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { settle } from './sample';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

async function tryHint(page: Page, word: string) {
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

test('the app never links to the lab, or downloads it', async ({ page }) => {
  const files: string[] = [];
  page.on('request', (r) => files.push(new URL(r.url()).pathname));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  await expect(page.locator('a[href*="/lab"]')).toHaveCount(0);
  expect(files.filter((f) => f.includes('/Lab-'))).toEqual([]);

  await page.goto('/lab');
  await expect(page.getByRole('heading', { level: 1, name: 'Lab' })).toBeFocused();
  await expectNoAxeViolations(page);
  expect(files.filter((f) => /\/Lab-.*\.js/.test(f))).toHaveLength(1);
});

test('hint golf: find a hint, beat it, and send it to a friend', async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: (data: ShareData) => {
        document.title = data.url ?? '';
        return Promise.resolve();
      },
    });
  });
  await page.goto('/lab/golf');
  const title = 'Find a short hint that could only mean DOLPHIN';
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeFocused();

  await tryHint(page, 'send');
  const tries = page.getByRole('list', { name: 'Hints you’ve tried, newest first' });
  await expect(tries.getByText(/^Also fits [A-Z]+, [A-Z]+ and \d+ more\.$/)).toBeVisible();
  await expectNoAxeViolations(page);

  await tryHint(page, 'dlop');
  await expect(page.getByRole('alert')).toBeVisible();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');

  await tryHint(page, 'polish');
  await expect(page.getByRole('heading', { level: 1, name: /over par$/ })).toBeFocused();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Look for a shorter one' }).click();

  await tryHint(page, 'hold');
  await expect(page.getByText(/^HOLD could only mean DOLPHIN\./)).toBeVisible();
  await page.getByRole('button', { name: 'Send your hint to a friend' }).click();
  await expect(page).toHaveTitle(/\/lab\/golf\/1\/hold$/);

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(await page.title());
  await expect(
    friend.getByRole('heading', { level: 1, name: 'One hint. What’s the word?' }),
  ).toBeFocused();
  await expect(friend.getByText('DOLPHIN')).toHaveCount(0);
  await expectNoAxeViolations(friend);
  await tryHint(friend, 'harness');
  await expect(friend.getByText('Guessed HARNESS. Not it.')).toBeAttached();
  await tryHint(friend, 'dolphin');
  await expect(friend.getByRole('heading', { level: 1, name: 'You got it' })).toBeFocused();
  await expect(friend.getByText('in 2 guesses')).toBeVisible();
  await friend.getByRole('button', { name: 'Find a hint' }).click();
  await expect(friend.getByRole('heading', { level: 1, name: /HARVEST$/ })).toBeFocused();
  await friend.context().close();
});

test('hint golf: fits 320 px, and says when a link is broken', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/lab/golf');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  for (const word of ['send', 'hose', 'shoe', 'nor', 'lane']) {
    await tryHint(page, word);
    await expect(page.getByText(`${word.toUpperCase()}.`, { exact: true })).toBeAttached();
  }
  await expect(page.getByRole('button', { name: 'Show me' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await page.goto('/lab/golf/1/zebra');
  await expect(
    page.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeFocused();
});
