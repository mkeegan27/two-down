import { expect, test, type Page } from '@playwright/test';
import { coverEdges, press, settle, startSample, startTurn } from './sample';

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

/** The Home Screen app on a folded iPhone Duo, where the camera and clock cover one side. */
const APP_UPRIGHT = { size: { width: 466, height: 678 }, covered: { right: 84, bottom: 34 } };
const APP_CAMERA_RIGHT = { size: { width: 678, height: 466 }, covered: { right: 84, bottom: 34 } };
const APP_CAMERA_LEFT = { size: { width: 678, height: 466 }, covered: { left: 84, bottom: 34 } };

/** Every button on the page, or in what's open over it, is clear of the sides the phone covers. */
async function expectClearOfCamera(
  page: Page,
  { size, covered }: { size: { width: number }; covered: { left?: number; right?: number } },
  inside = 'body',
) {
  await settle(page);
  const buttons = page.locator(inside).locator('button:visible, a:visible, label:visible');
  const boxes = await buttons.evaluateAll((all) =>
    all.map((el) => {
      const { left, right } = el.getBoundingClientRect();
      return { name: el.getAttribute('aria-label') ?? el.textContent, left, right };
    }),
  );
  expect(boxes.length).toBeGreaterThan(0);
  const start = covered.left ?? 0;
  const end = size.width - (covered.right ?? 0);
  expect(boxes.filter(({ left, right }) => left < start || right > end)).toEqual([]);
}

for (const [name, phone] of [
  ['upright', APP_UPRIGHT],
  ['sideways, camera on the right', APP_CAMERA_RIGHT],
  ['sideways, camera on the left', APP_CAMERA_LEFT],
] as const) {
  test(`folded ${name}, the camera covers no button`, async ({ page }) => {
    await page.setViewportSize(phone.size);
    await coverEdges(page, phone.covered);
    await page.goto('/');
    await page.getByRole('button', { name: 'Start a game with a friend' }).waitFor();
    await expectClearOfCamera(page, phone);

    await page.getByRole('button', { name: 'Menu' }).click();
    await expectClearOfCamera(page, phone, '.game-menu-panel');
    await page.getByRole('button', { name: 'Menu' }).click();

    await page.getByRole('button', { name: 'How to play' }).click();
    await expectClearOfCamera(page, phone, '.sheet');
    await page.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'Same room? One phone' }).click();
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await expectClearOfCamera(page, phone);

    await playFourHints(page);
    await expectClearOfCamera(page, phone);
    await page.getByRole('button', { name: 'Menu' }).click();
    await expectClearOfCamera(page, phone, '.game-menu-panel');
  });
}

for (const [name, size, covered] of [
  ['in Safari', FOLDED, {}],
  ['in the Home Screen app', APP_UPRIGHT.size, APP_UPRIGHT.covered],
] as const) {
  test(`folded upright ${name}, every way into a game is on the first screen`, async ({ page }) => {
    await page.setViewportSize(size);
    await coverEdges(page, covered);
    if (size !== FOLDED) {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
      });
    }
    await page.goto('/');
    const bottom = size.height - ('bottom' in covered ? covered.bottom : 0);
    for (const way of [
      'Start a game with a friend',
      'Try it on your own',
      'Same room? One phone',
      'Join with a code',
    ]) {
      const button = await page.getByRole('button', { name: way }).boundingBox();
      if (!button) throw new Error(`No ${way}`);
      expect(button.y + button.height).toBeLessThanOrEqual(bottom);
    }
  });
}
