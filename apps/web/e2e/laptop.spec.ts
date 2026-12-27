import { expect, test, type Page } from '@playwright/test';
import { settle, startSample, startTurn } from './sample';

/** At a laptop: a mouse that hovers, and a real keyboard. */
test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

/** How far a button has risen, and whether its face is tinted. */
function look(page: Page, name: string | RegExp) {
  return page.getByRole('button', { name }).evaluate((el) => {
    const css = getComputedStyle(el);
    return {
      y: css.transform === 'none' ? 0 : new DOMMatrixReadOnly(css.transform).m42,
      tinted: css.backgroundImage !== 'none',
    };
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`buttons answer the mouse, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await startSample(page);
    const name = 'I’m Sam';
    const button = page.getByRole('button', { name });
    await settle(page);
    expect(await look(page, name)).toEqual({ y: 0, tinted: false });
    const box = await button.boundingBox();
    if (!box) throw new Error('No button');
    // By its bottom edge, which must not slip out from under the mouse as it rises.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 0.5);
    await settle(page);
    expect(await look(page, name)).toEqual({
      y: reducedMotion === 'reduce' ? 0 : -2,
      tinted: true,
    });
    await page.mouse.down();
    await settle(page);
    expect(await look(page, name)).toEqual({
      y: reducedMotion === 'reduce' ? 0 : 3,
      tinted: false,
    });
    await page.mouse.up();

    // Keys tint too, but stay put.
    await expect(page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeFocused();
    await settle(page);
    await page.getByRole('button', { name: 'H', exact: true }).hover();
    expect(await look(page, /^H$/)).toEqual({ y: 0, tinted: true });
  });

  test(`a letter that isn’t in the tiles shows on the row, motion: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await startSample(page);
    await startTurn(page, 'Sam');
    await page.keyboard.type('ha');
    await settle(page);
    const row = page.locator('.word-input[aria-pressed="true"] .word-cells');
    // Pressed and read in one go, before the row is still again.
    const moved = await row.evaluate((el) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));
      return el.getAnimations().flatMap((a) => {
        const frames = a.effect instanceof KeyframeEffect ? a.effect.getKeyframes() : [];
        return frames.map((f) => ('transform' in f ? 'moves' : 'dims'));
      });
    });
    expect(new Set(moved)).toEqual(new Set([reducedMotion === 'reduce' ? 'dims' : 'moves']));
    await expect(page.getByRole('status')).toHaveText('No Z left in your tiles.');
    // The next letter goes down as ever.
    await page.keyboard.type('re');
    await expect(page.getByRole('button', { name: 'Play HARE' })).toBeVisible();
    await settle(page);
    expect(await row.evaluate((el) => el.getAnimations().length)).toBe(0);
  });
}
