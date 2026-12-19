import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const themes = [
  { name: 'light', colorScheme: 'light', contrast: 'no-preference' },
  { name: 'dark', colorScheme: 'dark', contrast: 'no-preference' },
  { name: 'high contrast', colorScheme: 'light', contrast: 'more' },
] as const;

for (const { name, colorScheme, contrast } of themes) {
  test(`has no WCAG 2.2 AA violations in the ${name} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, contrast });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();

    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(violations).toEqual([]);
  });
}

test('names every tile state in words, not only color', async ({ page }) => {
  await page.goto('/');
  // The accessibility tree is what a screen reader gets: the decorative tiles drop out.
  await expect(page.getByRole('region', { name: 'How tiles read' })).toMatchAriaSnapshot(`
    - heading "How tiles read" [level=2]
    - list:
      - listitem: Right spot
      - listitem: In the word
      - listitem: Not in the word
  `);
});

test('reflows at 320 px without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test("names today's puzzle", async ({ page }) => {
  await page.goto('/');
  // Before launch every puzzle is a test puzzle; numbering restarts at No. 1 on launch day.
  await expect(page.getByText(/(Test puzzle|No\.) \d+ · [78] letters/)).toBeVisible();
});

test('moves on to the next puzzle at midnight', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-18T23:59:00') });
  await page.goto('/');
  await expect(page.getByText('Test puzzle 1 · 7 letters')).toBeVisible();
  await page.clock.fastForward('02:00');
  await expect(page.getByText('Test puzzle 2 · 7 letters')).toBeVisible();
  await expect(page.getByText(/Saturday, December 19, 2026/)).toBeVisible();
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
