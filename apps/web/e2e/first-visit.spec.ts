import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { settle, WIN } from './sample';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

const themes = [
  { name: 'light', colorScheme: 'light', contrast: 'no-preference' },
  { name: 'dark', colorScheme: 'dark', contrast: 'no-preference' },
  { name: 'high contrast', colorScheme: 'light', contrast: 'more' },
] as const;

test('counts a tap that lands while one screen is still turning into the next', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  await page.locator('.turn').waitFor();
  const key = await page
    .getByRole('group', { name: 'Letters' })
    .getByRole('button', { name: /^Q/ })
    .boundingBox();
  if (!key) throw new Error('No Q key');
  await page.mouse.click(key.x + key.width / 2, key.y + key.height / 2);
  await expect(
    page.getByRole('button', { name: 'Guess your word: Q, 1 of 7 letters' }),
  ).toBeVisible();
});

for (const { name, colorScheme, contrast } of themes) {
  test(`says what the game is on a first visit, in the ${name} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, contrast });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'A daily word puzzle for two' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
}

test('keeps every way in on screen, and fits 320 px', async ({ page }) => {
  // An iPhone SE, the shortest phone in common use.
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Join with a code' })).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBe(0);
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  expect(await overflow()).toBe(0);
});

test('plays the solo round by keyboard, then offers a game with a friend', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two hints are in' })).toBeFocused();
  await expect(page.getByRole('list', { name: 'Hints from your partner' })).toMatchAriaSnapshot(`
    - list "Hints from your partner":
      - listitem: "BLACK: B not in the word, L not in the word, A in the word, C right spot, K in the word."
      - listitem: "PANEL: P right spot, A right spot, N right spot, E in the word, L not in the word."
  `);
  await expectNoAxeViolations(page);

  // A wrong guess costs nothing here, and offers a way on.
  await expect(page.getByRole('button', { name: 'Show me' })).toHaveCount(0);
  await page.keyboard.type('panicky');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Not quite! Hints light up, guesses don’t.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show me' })).toBeVisible();

  await page.keyboard.type('pancake');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Got it. Now you give the hint' }),
  ).toBeFocused();
  await expect(page.getByRole('region', { name: 'Their word' })).toContainText(
    'Their word is CUSTARD.',
  );
  await page.keyboard.type('coast');
  await expectNoAxeViolations(page);
  await page.keyboard.press('Enter');

  // Their partner's turn plays out: the hint is on the board, and a guess goes down block by block.
  await expect(page.getByRole('heading', { level: 1, name: 'Your partner’s turn' })).toBeFocused();
  await expect(page.getByRole('list', { name: 'Your hints' })).toContainText('COAST');
  // `waitFor` looks on every frame, so it can't miss what's only up for a moment.
  await page.locator('.word-row--coming .tile').nth(6).waitFor();
  await page.getByText('Solved: CUSTARD.').waitFor({ state: 'attached' });

  // They got it from that hint, so it ends like any other win.
  await expect(page.getByRole('heading', { level: 1, name: 'You solved it!' })).toBeFocused();
  await expect(page.getByText('You and your partner, in 6 turns.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: /^That’s the game/ })).toBeFocused(WIN);
  await expect(page.getByText('Their word: CUSTARD.')).toBeAttached();
  await expect(
    page.getByText('Your COAST showed them 4 letters, 1 in the right spot.'),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Start with a hint' })).toBeFocused();
});

test('goes back while the partner is guessing, and starts over cleanly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const hintGiven = async () => {
    await page.getByRole('button', { name: 'Try it on your own' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Two hints are in' })).toBeFocused();
    await expect(page.locator('.word-row--coming')).toHaveCount(0);
    await page.keyboard.type('pancake');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: /^Got it/ })).toBeFocused();
    await page.keyboard.type('coast');
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Your partner’s turn' }),
    ).toBeFocused();
  };
  await hintGiven();
  await page.locator('.word-row--coming .tile').nth(1).waitFor();
  await page.getByRole('button', { name: 'Back' }).click();

  // It isn't motion, so it's there with Reduce Motion on, and only the celebration is left out.
  await hintGiven();
  await expect(page.getByRole('heading', { level: 1, name: /^That’s the game/ })).toBeFocused(WIN);
});

test('shows the word when asked, and leaves nothing behind', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two hints are in' })).toBeFocused();
  await page.keyboard.type('panicky');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Now you give the hint', exact: true }),
  ).toBeFocused();
  await expect(page.getByText('Your word: PANCAKE.')).toBeAttached();

  // A word that was shown isn't solved, so there's no win to play.
  await page.keyboard.type('coast');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: /^That’s the game/ })).toBeFocused();
  await expect(page.getByText(/^Your hint: COAST/)).toBeAttached();

  // Trying it isn't playing: the one-phone game still starts from the names.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Same room? One phone' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Who’s playing?' })).toBeFocused();
});

test('gives a shared link a picture and a line about the game', async ({ page, request }) => {
  await page.goto('/');
  const tag = (name: string) => page.locator(`meta[property="og:${name}"]`).getAttribute('content');
  expect(await tag('title')).toBe('2 Down');
  const image = new URL((await tag('image')) ?? '');
  const file = await request.get(image.pathname);
  expect(file.headers()['content-type']).toBe('image/png');
});
