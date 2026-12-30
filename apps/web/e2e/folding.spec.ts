import { expect, test, type Page } from '@playwright/test';
import { press, settle, startSample, startTurn } from './sample';

/** What Safari gives a page on an iPhone Duo, with its bars showing. */
const FOLDED = { width: 382, height: 580 };
const FOLDED_SIDEWAYS = { width: 594, height: 340 };
const UNFOLDED = { width: 669, height: 825 };
const UNFOLDED_SIDEWAYS = { width: 951, height: 543 };

async function box(page: Page, selector: string) {
  const found = await page.locator(selector).boundingBox();
  if (!found) throw new Error(`No ${selector}`);
  return { ...found, right: found.x + found.width, bottom: found.y + found.height };
}

const ROW = '.word-input[aria-pressed="true"] .word-cells';

/** The row being typed in is on the screen, and the keys aren't over it. */
async function expectRowInView(page: Page) {
  await expect(async () => {
    const row = await box(page, ROW);
    const keys = await box(page, '.controls');
    const height = page.viewportSize()?.height ?? 0;
    expect(row.y).toBeGreaterThanOrEqual(0);
    expect(row.bottom).toBeLessThanOrEqual(height);
    expect(row.right <= keys.x || row.bottom <= keys.y).toBe(true);
  }).toPass({ timeout: 3_000 });
}

/** Sam and Maya each give two hints, and it's Sam's turn again. */
async function playFourHints(page: Page) {
  await startSample(page);
  for (const [player, word] of [
    ['Sam', 'hare'],
    ['Maya', 'hold'],
    ['Sam', 'stove'],
    ['Maya', 'polish'],
  ] as const) {
    await startTurn(page, player);
    await page.keyboard.type(word);
    await page.keyboard.press('Enter');
  }
  await startTurn(page, 'Sam');
}

test('folding and unfolding mid-word keeps the letters, with their row in view', async ({
  page,
}) => {
  await page.setViewportSize(FOLDED);
  await playFourHints(page);
  await page.keyboard.type('oun');
  await expectRowInView(page);

  for (const size of [UNFOLDED_SIDEWAYS, UNFOLDED, FOLDED_SIDEWAYS, FOLDED]) {
    await page.setViewportSize(size);
    await expect(page.getByRole('button', { name: 'Play OUN' })).toBeVisible();
    await expectRowInView(page);
  }
  await page.keyboard.type('ce');
  await press(page, 'Play OUNCE');
  await expect(page.getByRole('button', { name: 'I’m Maya' })).toBeVisible();
});

for (const [name, size] of [
  ['folded', FOLDED_SIDEWAYS],
  ['unfolded', UNFOLDED_SIDEWAYS],
] as const) {
  test(`sideways and ${name}, the keys are beside the words and all on the screen`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await playFourHints(page);
    await settle(page);
    const keys = await box(page, '.controls');
    // This many hints can be taller than the screen, which scrolls while the keys stay put.
    for (const word of ['mine', 'theirs']) {
      const panel = await box(page, `[aria-labelledby="${word}-title"]`);
      expect(panel.right).toBeLessThanOrEqual(keys.x);
    }
    expect(keys.y).toBeGreaterThanOrEqual(0);
    expect(keys.bottom).toBeLessThanOrEqual(size.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
  });
}
