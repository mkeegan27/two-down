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

  // It had an address in the lab at first.
  await page.goto('/lab/down-to-one/2');
  await expect(page).toHaveURL(/\d\/down-to-one\/2$/);

  await page.goto('/lab');
  await expect(page.getByRole('heading', { level: 1, name: 'Lab' })).toBeFocused();
  await expectNoAxeViolations(page);
  expect(files.filter((f) => /\/Lab-.*\.js/.test(f))).toHaveLength(2);
});

test('down to one: count down with hints', async ({ page }) => {
  await page.goto('/down-to-one');
  await expect(title(page, /^[\d,]+ words are possible$/)).toBeFocused();
  await expectNoAxeViolations(page);

  // Too short, and not a word: neither counts.
  await enter(page, 'nx');
  await expect(page.getByRole('alert')).toHaveText('A hint needs at least 3 letters.');
  await enter(page, 'xz');
  await expect(page.getByRole('alert')).toHaveText('NXXZ isn’t in the word list.');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');

  await enter(page, 'thread');
  const hints = page.getByRole('list', { name: 'Your hints' }).getByRole('listitem');
  await expect(hints).toHaveCount(1);
  await expect(hints.first()).toContainText(/From [\d,]+ words to \d+\./);
  await expect(page.getByText('Still to rule out: HOLDING, BOYHOOD')).toBeVisible();
  await expectNoAxeViolations(page);

  await enter(page, 'phone');
  await expect(title(page, 'Down to one in 2 hints')).toBeFocused();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Next word' }).click();
  await expect(page.getByText(/^Give hints until only HARVEST fits/)).toBeVisible();
});

test('down to one: right spots, long hints and the way out when stuck, at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/down-to-one');
  await expect(title(page, /words are possible$/)).toBeFocused();
  await enter(page, 'dolphins');
  await expect(page.getByRole('alert')).toHaveText('A hint can’t have DOLPHIN in it.');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Backspace');

  const hints = page.getByRole('list', { name: 'Your hints' }).getByRole('listitem');
  for (const [i, word] of ['nod', 'sea', 'tea', 'strawberry'].entries()) {
    await enter(page, word);
    await expect(hints).toHaveCount(i + 1);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(title(page, 'One hint would do it')).toBeFocused();

  await page.goto('/down-to-one/0');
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

test('down to one: a hint that’s off limits, and the daily’s past words', async ({ page }) => {
  const index = solo.downToOne.findIndex((t) => t.offLimits);
  const offLimits = solo.downToOne[index]?.offLimits ?? '';
  await page.goto(`/down-to-one/${index + 1}`);
  await expect(page.getByText(`Off limits: ${offLimits.toUpperCase()}`)).toBeVisible();
  await expectNoAxeViolations(page);
  await enter(page, offLimits);
  await expect(page.getByRole('alert')).toHaveText(
    `${offLimits.toUpperCase()} is off limits for this one.`,
  );

  // After every second word comes one the daily has had.
  await page.route('**/api/played', (route) => route.fulfill({ json: { words: ['dolphin'] } }));
  await page.goto('/down-to-one/2');
  await expect(title(page, /words are possible$/)).toBeFocused();
  await enter(page, solo.downToOne[1]?.best[0] ?? '');
  await expect(title(page, 'Down to one, in one hint!')).toBeFocused();
  await page.getByRole('button', { name: 'Next word' }).click();
  await expect(page).toHaveURL(/\/down-to-one\/day1$/);
  await expect(page.getByText(/^Give hints until only DOLPHIN fits/)).toBeVisible();
  await enter(page, 'thread');
  await expect(page.getByText(/^Still to rule out/)).toBeVisible();
  await enter(page, 'phone');
  await expect(title(page, 'Down to one in 2 hints')).toBeFocused();
  await expect(page.getByText('2 hints, 11 letters.')).toBeVisible();

  // They come from the server, so say so when it can't be reached.
  await page.route('**/api/played', (route) => route.abort());
  await page.goto('/down-to-one/day1');
  await expect(title(page, 'Couldn’t get the word')).toBeFocused();
  await page.route('**/api/played', (route) => route.fulfill({ json: { words: ['dolphin'] } }));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('To beat: 2 hints, 11 letters.')).toBeVisible();
});

test('down to one: your best for each word is kept, and there to beat', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('2down:played', 'true');
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play on one phone' })).toBeVisible();
  await expect(page.getByText('A word game for one')).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Play Down to one' }).click();
  await expect(page.getByText(/^Give hints until only DOLPHIN fits/)).toBeVisible();
  await expect(page).toHaveURL(/\/down-to-one\/1$/);

  const clear = async (...hints: string[]) => {
    await expect(title(page, /words are possible$/)).toBeFocused();
    for (const [i, hint] of hints.entries()) {
      await enter(page, hint);
      if (i < hints.length - 1) await expect(page.getByText(/^Still to rule out/)).toBeVisible();
    }
  };
  await clear('thread', 'phone');
  await expect(title(page, 'Down to one in 2 hints')).toBeFocused();
  await expect(page.getByText('2 hints, 11 letters.')).toBeVisible();
  await page.getByRole('button', { name: 'Beat your best' }).click();
  await expect(page.getByText('To beat: 2 hints, 11 letters.')).toBeVisible();
  await clear('another');
  await expect(title(page, 'New best!')).toBeFocused();
  await expect(page.getByText('1 hint, 7 letters. It was 2 hints, 11 letters.')).toBeVisible();
  await expect(page.getByText('There’s a 4-letter hint that does it.')).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Your words' }).click();
  await expect(title(page, 'Your words')).toBeFocused();
  await expectNoAxeViolations(page);
  // On to a new word from here, and back out again.
  await page.getByRole('button', { name: 'Next word' }).click();
  await expect(page.getByText(/^Give hints until only HARVEST fits/)).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(title(page, 'Your words')).toBeFocused();
  await page.getByRole('button', { name: /^DOLPHIN/ }).click();
  await expect(title(page, '1 hint, 7 letters')).toBeFocused();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Beat your best' }).click();
  await clear('hold');
  await expect(title(page, 'New best!')).toBeFocused();
  await expect(page.getByText('1 hint, 4 letters. It was 7.')).toBeVisible();
  await expect(page.getByText('★ That’s the shortest hint we know of.')).toBeVisible();
  // They'd cleared it before, so Back goes to their words.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(title(page, 'Your words')).toBeFocused();

  // From the start screen, it opens without loading a new page.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Down to one' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.evaluate(() => (document.title = 'same page'));
  await page.getByRole('button', { name: 'Play Down to one' }).click();
  await expect(page.getByText(/^Give hints until only HARVEST fits/)).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(title(page, '2 Down')).toBeFocused();
  await page.getByRole('button', { name: 'Your words' }).click();
  await expect(title(page, 'Your words')).toBeFocused();
  await page.goBack();
  await expect(title(page, '2 Down')).toBeFocused();
  await page.goForward();
  await expect(title(page, 'Your words')).toBeFocused();
  await expect(page.getByRole('button', { name: /^DOLPHIN/ })).toContainText('1 hint, 4 letters');
  await expect(page).toHaveTitle('same page');
});

test('down to one: scores are kept on the server, and come back to a phone that lost its copy', async ({
  page,
}) => {
  // Cleared before scores went to the server, so only the phone has them.
  await page.goto('/privacy');
  await page.evaluate(() => {
    localStorage.setItem('2down:played', 'true');
    localStorage.setItem(
      '2down:down-to-one',
      JSON.stringify({
        version: 1,
        words: [{ id: '1', word: 'dolphin', bests: [['thread', 'phone'], ['another']] }],
        next: { id: '2', word: 'harvest' },
      }),
    );
  });
  const sent = () =>
    page.waitForResponse(
      (r) => r.url().endsWith('/api/down-to-one') && r.request().method() === 'POST' && r.ok(),
    );
  const moved = sent();
  await page.goto('/down-to-one');
  await moved;
  await expect(page.getByText('To beat: 1 hint, 7 letters.')).toBeVisible();
  const beaten = sent();
  await enter(page, 'hold');
  await expect(title(page, 'New best!')).toBeFocused();
  await beaten;

  // Browsers clear what a page has saved, and leave the server's cookies.
  const lose = () =>
    page.evaluate(() => {
      localStorage.removeItem('2down:down-to-one');
    });
  await lose();
  await page.goto('/down-to-one/words');
  await page.getByRole('button', { name: /^DOLPHIN/ }).click();
  await expect(title(page, '1 hint, 4 letters')).toBeFocused();
  await expect(page.getByRole('listitem')).toHaveCount(3);

  // The start screen finds them too, for the next time it opens.
  await lose();
  await page.goto('/');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('2down:down-to-one')))
    .toContain('harvest');
  await expect(page.getByText('A word game for one')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Solo game', { exact: true })).toBeVisible();
});

test('down to one: works without the server, and sends the score later', async ({ page }) => {
  await page.route('**/api/down-to-one', (route) => route.abort());
  await page.goto('/down-to-one');
  await expect(title(page, /words are possible$/)).toBeFocused();
  await enter(page, 'hold');
  await expect(title(page, 'Down to one, in one hint!')).toBeFocused();
  await page.unroute('**/api/down-to-one');
  const sent = page.waitForResponse(
    (r) => r.url().endsWith('/api/down-to-one') && r.request().method() === 'POST',
  );
  await page.goto('/down-to-one/words');
  expect((await sent).status()).toBe(200);
  await expect(page.getByRole('button', { name: /^DOLPHIN/ })).toContainText('1 hint, 4 letters');
});

test('someone new who clears a word can find it again', async ({ page }) => {
  await page.goto('/');
  // Their first screen is about playing with a friend.
  await expect(page.getByRole('button', { name: 'Start a game with a friend' })).toBeVisible();
  await expect(page.getByText('Down to one')).toHaveCount(0);
  await page.goto('/down-to-one');
  await expect(title(page, /words are possible$/)).toBeFocused();
  await enter(page, 'hold');
  await expect(title(page, 'Down to one, in one hint!')).toBeFocused();
  await page.goto('/');
  await page.getByRole('button', { name: 'Your words in Down to one' }).click();
  await expect(title(page, 'Your words')).toBeFocused();
  await expectNoAxeViolations(page);
});
