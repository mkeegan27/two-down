import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import solo from '../../../data/solo.json' with { type: 'json' };
import { settle } from './sample';

const RIDDLE = solo.whatFits[1] ?? { fits: [] };
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

async function enter(page: Page, word: string) {
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

const title = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name, exact: true });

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

test('down to one: count down with hints, then a friend guesses from them', async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: (data: ShareData) => {
        document.title = data.url ?? '';
        return Promise.resolve();
      },
    });
  });
  await page.goto('/lab/down-to-one');
  await expect(title(page, 'Get both words down to one')).toBeFocused();
  await expectNoAxeViolations(page);

  // Too short, and not a word: neither counts.
  await enter(page, 'nx');
  await expect(page.getByRole('alert')).toHaveText('A hint needs at least 3 letters.');
  await enter(page, 'xz');
  await expect(page.getByRole('alert')).toHaveText('NXXZ isn’t in the word list.');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');

  await enter(page, 'thread');
  for (const word of ['DOLPHIN', 'HARVEST']) {
    const hints = page.getByRole('list', { name: `Your hints for ${word}` }).getByRole('listitem');
    await expect(hints).toHaveCount(1);
    await expect(hints).toContainText(/From [\d,]+ words to 3\./);
  }
  await expect(page.getByText(/^Still to rule out: [A-Z]+, [A-Z]+$/)).toHaveCount(2);
  await expectNoAxeViolations(page);

  await enter(page, 'phone');
  await expect(title(page, 'Two down in 2 hints')).toBeFocused();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Send your hints to a friend' }).click();
  await expect(page).toHaveTitle(/\/lab\/down-to-one\/1\/thread-phone$/);

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(await page.title());
  await expect(title(friend, 'Guess both from a friend’s 2 hints')).toBeFocused();
  await expect(friend.getByText('DOLPHIN')).toHaveCount(0);
  await expectNoAxeViolations(friend);
  await enter(friend, 'harness');
  await expect(friend.getByText('Guessed HARNESS. Not it.')).toBeAttached();
  await enter(friend, 'dolphin');
  await expect(friend.getByText('Solved: DOLPHIN.')).toBeAttached();
  await expect(friend.getByRole('button', { name: /^Guess the second word/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await enter(friend, 'harvest');
  await expect(title(friend, 'You got them both')).toBeFocused();
  await friend.getByRole('button', { name: 'Give some hints' }).click();
  await expect(title(friend, 'Get both words down to one')).toBeFocused();
  await friend.context().close();
});

test('down to one: one word done first, and the way out when stuck, at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/lab/down-to-one');
  await expect(title(page, 'Get both words down to one')).toBeFocused();
  await enter(page, 'dolphins');
  await expect(page.getByRole('alert')).toHaveText('A hint can’t have DOLPHIN in it.');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Backspace');

  const hints = (word: string) =>
    page.getByRole('list', { name: `Your hints for ${word}` }).getByRole('listitem');
  for (const [i, word] of ['holiday', 'nod', 'pink', 'moo'].entries()) {
    await enter(page, word);
    await expect(hints('HARVEST')).toHaveCount(i + 1);
  }
  // HOLIDAY was enough for DOLPHIN, so the rest are for HARVEST.
  await expect(hints('DOLPHIN')).toHaveCount(1);
  await expect(page.getByText('Solved: DOLPHIN.')).toBeAttached();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(title(page, 'One hint would do it')).toBeFocused();

  await page.goto('/lab/down-to-one/1/dolphins');
  await expect(title(page, 'This link doesn’t work')).toBeFocused();
});

test('what fits: find every word a hint could mean', async ({ page }) => {
  await page.goto('/lab/what-fits/2');
  await expect(title(page, '3 words are possible')).toBeFocused();
  await expectNoAxeViolations(page);
  const [first = '', ...rest] = RIDDLE.fits;
  await enter(page, 'dolphin');
  await expect(page.getByRole('alert')).toHaveText('DOLPHIN doesn’t fit the colors.');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Backspace');
  await enter(page, first);
  await expect(page.getByText('1 of 3 so far.')).toBeVisible();
  for (const [i, word] of rest.entries()) {
    await enter(page, word);
    if (i === 0) await expect(page.getByText('2 of 3 so far.')).toBeVisible();
  }
  await expect(title(page, 'You got all 3')).toBeFocused();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Next hint' }).click();
  await expect(title(page, '4 words are possible')).toBeFocused();
});
