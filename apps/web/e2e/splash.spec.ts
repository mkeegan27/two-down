import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { playedBefore } from './sample';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const themes = [
  { name: 'light', colorScheme: 'light', contrast: 'no-preference' },
  { name: 'dark', colorScheme: 'dark', contrast: 'no-preference' },
  { name: 'high contrast', colorScheme: 'light', contrast: 'more' },
] as const;

for (const { name, colorScheme, contrast } of themes) {
  test(`has no WCAG 2.2 AA violations in the ${name} theme`, async ({ page }) => {
    await playedBefore(page);
    await page.emulateMedia({ colorScheme, contrast });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();

    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(violations).toEqual([]);
  });
}

test('explains how to play in a sheet, and names every tile state in words', async ({ page }) => {
  await page.goto('/');
  const open = page.getByRole('button', { name: 'How to play' });
  await open.click();
  const sheet = page.getByRole('dialog', { name: 'How to play' });
  await expect(sheet).toBeVisible();
  // The accessibility tree is what a screen reader gets: the decorative tiles drop out.
  await expect(sheet.getByRole('list')).toMatchAriaSnapshot(`
    - list:
      - listitem:
        - heading "You each have a secret word" [level=3]
        - paragraph: /Same length, [78] letters, but different words\\. You can’t see yours\\./
      - listitem:
        - heading "You hold your partner’s letters" [level=3]
        - paragraph: /Your 1[12] tiles are every letter of their word, mixed with 4 extra decoy letters\\. They hold yours\\./
      - listitem:
        - heading "Spell a hint, or guess yours" [level=3]
        - paragraph: /any length from 3 letters up/
      - listitem:
        - heading "Hints light up their word" [level=3]
        - paragraph: Teal is the right spot, orange is in the word, grey is not. Solve both words within 9 turns.
  `);
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
  // Escape closes it and puts focus back where it was.
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(open).toBeFocused();
});

test('slides the sheet away before it closes, unless motion is off', async ({ page }) => {
  await page.goto('/');
  const sheet = page.getByRole('dialog', { name: 'How to play' });
  /** Presses Got it, and says whether the sheet was still open right after. */
  const lingers = async () => {
    await page.getByRole('button', { name: 'How to play' }).click();
    return sheet.getByRole('button', { name: 'Got it' }).evaluate((button: HTMLElement) => {
      button.click();
      return button.closest('dialog')?.open;
    });
  };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await lingers()).toBe(true);
  await expect(sheet).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await lingers()).toBe(false);
});

test('keeps the page still behind the sheet', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be sent a swipe.');
  await page.setViewportSize({ width: 360, height: 480 });
  await page.goto('/');
  const cdp = await page.context().newCDPSession(page);
  /** Drags a finger up (or down) the middle of the screen, and lets the page settle. */
  const swipe = async (from: number, to: number) => {
    const at = (y: number) => [{ x: 180, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let i = 1; i <= 10; i++) {
      const y = from + ((to - from) * i) / 10;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
  };
  const pageTop = () => page.evaluate(() => window.scrollY);

  await swipe(300, 240);
  expect(await pageTop()).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'How to play' }).click();
  const sheet = page.getByRole('dialog', { name: 'How to play' });
  await expect(sheet).toBeVisible();
  const opened = await pageTop();
  const sheetTop = () => sheet.evaluate((el) => el.scrollTop);
  // On to the end of the sheet and past it, back to its start and past that,
  // then on the dimmed page above it.
  for (let i = 0; i < 4; i++) await swipe(450, 60);
  expect(await sheetTop()).toBeGreaterThan(0);
  expect(await pageTop()).toBe(opened);
  for (let i = 0; i < 4; i++) await swipe(60, 450);
  expect(await sheetTop()).toBe(0);
  expect(await pageTop()).toBe(opened);
  await swipe(25, 1);
  expect(await pageTop()).toBe(opened);

  // Closed, the page scrolls again.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await swipe(60, 450);
  expect(await pageTop()).toBeLessThan(opened);
});

test('reflows at 320 px without sideways scrolling', async ({ page }) => {
  await playedBefore(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test("names today's puzzle", async ({ page }) => {
  await playedBefore(page);
  await page.goto('/');
  // Before launch every puzzle is a test puzzle; numbering restarts at No. 1 on launch day.
  await expect(page.getByText(/^Daily, (Test puzzle|No\.) \d+, [78] letters each$/)).toBeVisible();
});

test('moves on to the next puzzle at midnight', async ({ page }) => {
  await playedBefore(page);
  await page.clock.install({ time: new Date('2026-12-18T23:59:00') });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Friday, Dec 18' })).toBeVisible();
  await page.clock.fastForward('02:00');
  await expect(page.getByRole('heading', { name: 'Saturday, Dec 19' })).toBeVisible();
  await expect(page.getByText(/^Daily, Test puzzle 2, /)).toBeVisible();
});

test('switches between light and dark from the menu, and remembers it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Menu' }).click();
  const theme = page.getByRole('group', { name: 'Theme' });
  await expect(theme.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await theme.getByRole('radio', { name: 'Dark' }).check();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);

  // Set before the first paint on the next visit, whatever the phone says.
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute(
    'content',
    '#1a1917',
  );

  // Auto follows the phone again.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('group', { name: 'Theme' }).getByRole('radio', { name: 'Auto' }).check();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

/** Notes how each change of colors is shown: 'open' from the option tapped, or 'fade'. */
async function watchRecolors(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    new MutationObserver(() => {
      const kind = document.documentElement.dataset.recolor;
      if (kind) seen.push(kind);
    }).observe(document.documentElement, { attributeFilter: ['data-recolor'] });
    Object.assign(window, { recolors: seen });
  });
  return () => page.evaluate(() => (window as unknown as { recolors: string[] }).recolors);
}

test('opens the new colors out from the option tapped, and fades when the phone switches', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/');
  const html = page.locator('html');
  const recolors = await watchRecolors(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  const theme = page.getByRole('group', { name: 'Theme' });

  // The page is already light, so nothing moves.
  await theme.getByRole('radio', { name: 'Light' }).check();
  expect(await recolors()).toEqual([]);

  await theme.getByRole('radio', { name: 'Dark' }).check();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(html).not.toHaveAttribute('data-recolor');
  expect(await recolors()).toEqual(['open']);

  await theme.getByRole('radio', { name: 'Auto' }).check();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(html).not.toHaveAttribute('data-recolor');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(html).not.toHaveAttribute('data-recolor');
  expect(await recolors()).toEqual(['open', 'open', 'fade']);
});

test('ends on the last theme tapped, however fast', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  const at = async (name: string) => {
    const box = await page.locator('.segmented-option', { hasText: name }).boundingBox();
    if (!box) throw new Error(`No ${name} option`);
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const light = await at('Light');
  const dark = await at('Dark');
  for (const [x, y] of [dark, light, dark, light, dark]) await page.touchscreen.tap(x, y);
  const html = page.locator('html');
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(html).not.toHaveAttribute('data-recolor');
});

test('switches at once with Reduce Motion on', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  const recolors = await watchRecolors(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await recolors()).toEqual([]);
});
