import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { press, SAMPLE, settle, startSample, startTurn, WIN } from './sample';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  // Mid-motion, keys overlap and screens are see-through; check where they land.
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

test('plays the sample game to 5 of 9 by keyboard alone', async ({ page }) => {
  await startSample(page);
  await expect(page.getByRole('button', { name: 'Stuck? Reveal the words' })).toBeHidden();
  await expectNoAxeViolations(page);

  // Turn 1, Sam types HARE as a hint for Maya's word, HARVEST.
  await startTurn(page, 'Sam');
  await page.keyboard.type('hare');
  await expect(
    page.getByRole('button', {
      name: 'Hint for Maya: HARE: H right spot, A right spot, R right spot, E in the word.',
    }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Enter');

  // Turn 2, Maya hears Sam's hint, sees it as a row, and hints HOLD for DOLPHIN.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await startTurn(page, 'Maya');
  await expect(page.getByRole('status')).toHaveText(
    'Sam played HARE. H right spot, A right spot, R right spot, E in the word. Your turn.',
  );
  await expect(page.getByRole('list', { name: 'Hints from Sam' })).toMatchAriaSnapshot(`
    - list "Hints from Sam":
      - listitem: "HARE: H right spot, A right spot, R right spot, E in the word."
  `);
  await page.keyboard.type('hold');
  await page.keyboard.press('Enter');

  // Turn 3, Sam: STOVE.
  await startTurn(page, 'Sam');
  await expect(page.getByRole('status')).toHaveText(
    'Maya played HOLD. H in the word, O right spot, L right spot, D in the word. Your turn.',
  );
  await expect(page.getByRole('list', { name: 'Hints you gave Maya' })).toMatchAriaSnapshot(`
    - list "Hints you gave Maya":
      - listitem: "HARE: H right spot, A right spot, R right spot, E in the word."
  `);
  await page.keyboard.type('stove');
  await expect(page.getByRole('button', { name: 'Play STOVE' })).toBeVisible();
  await page.keyboard.press('Enter');

  // Turn 4, Maya moves to her own word, sees what the hints say, and guesses HARVEST.
  await startTurn(page, 'Maya');
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await expect(page.getByRole('button', { name: 'Guess yours' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Your word' })).toContainText(
    '1st letter H, 2nd letter A, 3rd letter R, 4th letter V, 5th letter E. Also in it: S, T.',
  );
  // The keys carry what the hints say: V is placed, T is in it, O isn't.
  const keys = page.getByRole('group', { name: 'Letters' });
  await expect(keys.getByRole('button', { name: 'V, right spot' })).toBeVisible();
  await expect(keys.getByRole('button', { name: 'T, in the word' })).toBeVisible();
  await expect(keys.getByRole('button', { name: 'O, not in the word' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.type('harvest');
  // The guess echoes only what the hints proved, never whether it's right.
  await expect(
    page.getByRole('button', {
      name: 'Guess your word: HARVEST, 7 of 7 letters. H, A, R, V, E where the hints put them',
    }),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Maya guessed HARVEST. Solved!')).toBeAttached();

  // Turn 5: Maya has solved, so Sam's keys start on Sam's own word.
  await startTurn(page, 'Sam');
  await expect(page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await page.keyboard.type('dolphin');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeFocused(WIN);
  await expect(page.getByText('5 of 9 turns.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Turn by turn' })).toMatchAriaSnapshot(`
    - heading "Turn by turn" [level=2]
    - list:
      - listitem: Sam played HARE. H right spot, A right spot, R right spot, E in the word.
      - listitem: Maya played HOLD. H in the word, O right spot, L right spot, D in the word.
      - listitem: Sam played STOVE. S in the word, T in the word, O not in the word, V right spot, E right spot.
      - listitem: Maya guessed HARVEST. Solved!
      - listitem: Sam guessed DOLPHIN. Solved!
  `);
  await expectNoAxeViolations(page);

  await expect(page.getByRole('region', { name: 'Best hint' })).toContainText(
    'Sam’s HARE placed 3 letters and found 1 more.',
  );

  // It ends on tomorrow. Nobody is "you" on a shared phone, so there's nobody to notify.
  const next = page.getByRole('region', { name: 'Maya goes first tomorrow' });
  await expect(next).toContainText('Test puzzle 2 opens in');
  await expect(next.getByRole('button')).toHaveCount(0);

  // Which mark is whose, for reading the card.
  await expect(page.getByText('Sam is the purple dot, Maya is the blue diamond.')).toBeAttached();

  // Sharing copies the game's shape, with no letters, where the phone has no share sheet.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => {
          (window as unknown as { copied: string }).copied = text;
          return Promise.resolve();
        },
      },
    });
  });
  await press(page, 'Share');
  await expect(page.getByRole('status')).toHaveText('Copied. Paste it anywhere.');
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(copied).toBe(
    [
      '2 Down · Test puzzle 1',
      '5/9',
      '🟣 Sam · 🔷 Maya',
      '',
      '🟣 🟩🟩🟩🟧',
      '🔷 🟧🟩🟩🟧',
      '🟣 🟧🟧⬜🟩🟩',
      '🔷 ✅',
      '🟣 ✅',
      '',
      new URL(page.url()).origin,
    ].join('\n'),
  );
});

test('spells a hint by tapping tiles, and a refused one costs nothing', async ({ page }) => {
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).tap();

  const tiles = page.getByRole('group', { name: 'Your tiles' });
  for (const letter of 'HC') await tiles.getByRole('button', { name: letter, exact: true }).tap();
  await page.getByRole('button', { name: 'Play HC' }).tap();
  await expect(page.getByRole('alert')).toHaveText('A hint needs at least 3 letters.');
  await expect(page.getByRole('img', { name: 'Turn 1 of 9' })).toBeVisible();

  // A used tile leaves the hand until it's taken back.
  await expect(tiles.getByRole('button', { name: 'C', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete last letter' }).tap();
  await expect(tiles.getByRole('button', { name: 'C', exact: true })).toHaveCount(1);
  for (const letter of 'ARE') await tiles.getByRole('button', { name: letter, exact: true }).tap();
  await page.getByRole('button', { name: 'Play HARE' }).tap();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeVisible();

  // Maya's tiles are all there; Sam's come back on Sam's next turn.
  await page.getByRole('button', { name: 'I’m Maya' }).tap();
  // Eleven tiles, plus the delete key, in two rows of 6.
  await expect(tiles.getByRole('button')).toHaveCount(12);
  expect(await handRows(page)).toBe(2);

  // Tapping Maya's own row of slots swaps the tiles for A to Z.
  await page.getByRole('button', { name: /^Guess your word/ }).tap();
  await expect(page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await expect(tiles).toHaveCount(0);
});

test('keeps your place after each letter, a refused word and backing out of a reveal', async ({
  page,
}) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  const tiles = page.getByRole('group', { name: 'Your tiles' });

  // A tile that's been used stays where it was, as a gap, and says so.
  await tiles.getByRole('button', { name: 'H', exact: true }).focus();
  await page.keyboard.press('Enter');
  const used = tiles.getByRole('button', { name: 'H, used' });
  await expect(used).toBeFocused();
  await expect(used).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('H is already in your hint.');

  await page.keyboard.type('vt');
  await press(page, 'Play HVT');
  await expect(page.getByRole('alert')).toHaveText('HVT isn’t in the word list.');
  await expect(page.getByRole('button', { name: 'Play HVT' })).toBeFocused();

  // Giving up is offered once a turn has been taken.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeFocused();
  await press(page, 'Stuck? Reveal the words');
  await expect(
    page.getByRole('group', { name: 'Reveal both words and end this game?' }),
  ).toBeFocused();
  await press(page, 'Keep playing');
  await expect(page.getByRole('button', { name: 'Stuck? Reveal the words' })).toBeFocused();
});

test('refuses the partner’s word as a guess, at no cost', async ({ page }) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type('harvest');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('That’s Maya’s word. Yours is still hidden.');
  await expect(page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Turn 1 of 9' })).toBeVisible();
});

test('holding delete takes the whole hint back; a tap takes one', async ({ page }) => {
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).tap();

  const tiles = page.getByRole('group', { name: 'Your tiles' });
  for (const letter of 'HARE') await tiles.getByRole('button', { name: letter, exact: true }).tap();
  const del = page.getByRole('button', { name: 'Delete last letter, hold to clear' });
  await del.tap();
  await expect(page.getByRole('button', { name: 'Play HAR' })).toBeVisible();

  // Let go early and it's just a tap. The page times this press itself: on a slow machine,
  // a mouse press timed from out here can last long enough to count as a hold.
  await del.evaluate(async (key) => {
    const at = { bubbles: true, button: 0 };
    key.dispatchEvent(new PointerEvent('pointerdown', at));
    await new Promise((resolve) => setTimeout(resolve, 200));
    key.dispatchEvent(new PointerEvent('pointerup', at));
    key.dispatchEvent(new MouseEvent('click', at));
  });
  await expect(page.getByRole('button', { name: 'Play HA' })).toBeVisible();

  await del.hover();
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  await expect(page.getByRole('status').filter({ hasText: 'Hint cleared' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play hint' })).toBeVisible();
  await expect(tiles.getByRole('button')).toHaveCount(12);
});

test('counts every press, even when the next finger lands before the last one lifts', async ({
  page,
}) => {
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).tap();

  const tiles = page.getByRole('group', { name: 'Your tiles' });
  // Two fingers down at once: the browser reports the touches but never a click.
  const touch = (name: string) =>
    tiles.getByRole('button', { name, exact: true }).dispatchEvent('pointerdown', { button: 0 });
  for (const letter of 'HARE') await touch(letter);
  await expect(page.getByRole('button', { name: 'Play HARE' })).toBeVisible();

  const del = page.getByRole('button', { name: 'Delete last letter' });
  for (let i = 0; i < 3; i++) await del.dispatchEvent('pointerdown', { button: 0 });
  await del.dispatchEvent('pointerup');
  await expect(page.getByRole('button', { name: 'Play H', exact: true })).toBeVisible();

  // A click with no touch, as a screen reader sends, still counts, and only once.
  await tiles.getByRole('button', { name: 'O', exact: true }).dispatchEvent('click');
  await expect(page.getByRole('button', { name: 'Play HO' })).toBeVisible();
  await del.press('Enter');
  await expect(page.getByRole('button', { name: 'Play H', exact: true })).toBeVisible();
});

test('Enter plays the word after clicking the keys on screen', async ({ page }) => {
  await startSample(page);
  await startTurn(page, 'Sam');

  const tiles = page.getByRole('group', { name: 'Your tiles' });
  for (const name of ['H', 'A', 'R'])
    await tiles.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Shuffle tiles' }).click();
  // Focus from the keyboard moves off too, once something else is clicked.
  await page.getByRole('button', { name: 'Shuffle tiles' }).focus();
  await tiles.getByRole('button', { name: 'E', exact: true }).click();
  await page.keyboard.press('Enter');

  await startTurn(page, 'Maya');
  await page.getByRole('button', { name: 'Guess yours' }).click();
  const letters = page.getByRole('group', { name: 'Letters' });
  await letters.getByRole('button', { name: /^Z/ }).click();
  await letters.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.keyboard.type('harvesz');
  await letters.getByRole('button', { name: /^Delete/ }).click();
  await letters.getByRole('button', { name: /^T/ }).click();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Sam' }),
  ).toBeVisible();
});

/** How many rows the hand's keys sit on. */
async function handRows(page: Page) {
  await settle(page);
  const tops = await page
    .getByRole('group', { name: 'Your tiles' })
    .locator('.key, .key-slot')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  return new Set(tops).size;
}

test('keeps every key on two rows when the word has 8 letters', async ({ page }) => {
  // Twelve tiles: rows of 7, delete taking the spare spot too.
  await startSample(page, {
    date: '2026-12-18',
    words: [
      { word: 'mountain', decoys: 'eslp' },
      { word: 'pancakes', decoys: 'ritu' },
    ],
  });
  await page.getByRole('button', { name: 'I’m Sam' }).tap();
  await expect(page.getByRole('group', { name: 'Your tiles' }).getByRole('button')).toHaveCount(13);
  expect(await handRows(page)).toBe(2);
  await expectNoAxeViolations(page);
});

test('switching keyboards never stretches delete on its way', async ({ page }) => {
  // With 8 letters, delete is two tiles wide in the hand, so it has the furthest to shrink.
  await startSample(page, {
    ...SAMPLE,
    words: [
      { word: 'countess', decoys: 'aghp' },
      { word: 'relative', decoys: 'bfmo' },
    ],
  });
  await startTurn(page, 'Sam');
  await settle(page);

  for (const to of ['Guess yours', 'Hint for Maya']) {
    const icons = await page.evaluate(async (name) => {
      const toggle = Array.from(document.querySelectorAll<HTMLElement>('.mode-toggle button')).find(
        (b) => b.textContent === name,
      );
      toggle?.click();
      // The new keyboard is in place by the next frame. Stop its keys there and step through.
      await new Promise(requestAnimationFrame);
      const icon = document.querySelector(
        '.keyboard-layer:not(.keyboard-layer--idle) .key--delete svg',
      );
      const glides = icon?.parentElement?.getAnimations() ?? [];
      return [0, 100, 150, 200, 300].map((ms) => {
        for (const glide of glides) {
          glide.pause();
          glide.currentTime = ms;
        }
        const box = icon?.getBoundingClientRect();
        return glides.length && box ? [Math.round(box.width), Math.round(box.height)] : null;
      });
    }, to);
    expect(icons).toEqual(Array(5).fill([22, 22]));
    await page.evaluate(() => {
      for (const a of document.getAnimations()) if (a.playState === 'paused') a.finish();
    });
    await settle(page);
  }
});

test('shuffles the tiles without touching the hint being spelled', async ({ page }) => {
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).tap();

  const tiles = page.getByRole('group', { name: 'Your tiles' });
  const letters = () => tiles.locator('[data-slot]').allTextContents();
  await tiles.getByRole('button', { name: 'H', exact: true }).tap();
  const before = await letters();

  await page.getByRole('button', { name: 'Shuffle tiles' }).tap();
  await settle(page);
  const after = await letters();
  expect(after).not.toEqual(before);
  expect([...after].sort()).toEqual([...before].sort());
  // Read out in the new order, without the H that's in the hint.
  await expect(page.getByRole('status').filter({ hasText: 'Tiles shuffled' })).toHaveText(
    `Tiles shuffled: ${after.join(', ')}.`,
  );
  await expect(page.getByRole('button', { name: 'Play H' })).toBeVisible();

  // Taking the H back puts it in the gap it left, wherever that went.
  await page.getByRole('button', { name: 'Delete last letter' }).tap();
  await expect(tiles.getByRole('button', { name: 'H', exact: true })).toHaveCount(1);
  await expect(tiles.getByRole('button')).toHaveCount(12);

  // Guessing has no tiles to shuffle.
  await page.getByRole('button', { name: /^Guess your word/ }).tap();
  await expect(page.getByRole('button', { name: 'Shuffle tiles' })).toHaveCount(0);
});

test('shuffles in place with Reduce Motion on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).tap();
  await page.getByRole('button', { name: 'Shuffle tiles' }).tap();
  const moving = await page.evaluate(
    () => document.querySelector('.keys--hand')?.getAnimations({ subtree: true }).length,
  );
  expect(moving).toBe(0);
});

test('fits a 7-letter hint on one row of the hand-off screen at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startSample(page);
  await startTurn(page, 'Sam');
  await page.keyboard.type('torches');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeFocused();
  const tiles = page.locator('.handoff-tiles .tile');
  await expect(tiles).toHaveCount(7);
  await settle(page);
  const tops = await tiles.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('keeps a guess in tiles on the hand-off screen', async ({ page }) => {
  await startSample(page);
  const tiles = page.locator('.handoff-tiles .tile');
  const guess = async (player: string, word: string) => {
    await startTurn(page, player);
    await press(page, /^Guess your word/);
    await page.keyboard.type(word);
    await page.keyboard.press('Enter');
  };

  await guess('Sam', 'harness');
  await expect(tiles).toHaveText(Array.from('HARNESS'));
  await expect(page.locator('.handoff-tiles .tile--empty')).toHaveCount(7);
  await expect(page.getByText('Sam guessed HARNESS. Not it.')).toBeAttached();

  await guess('Maya', 'harvest');
  await expect(tiles).toHaveText(Array.from('HARVEST'));
  await expect(page.locator('.handoff-tiles .tile--right')).toHaveCount(7);
  await expect(page.getByText('Maya guessed HARVEST. Solved!')).toBeAttached();
});

test('keeps private things off the hand-off screen', async ({ page }) => {
  await startSample(page);
  const text = (await page.locator('main').textContent()) ?? '';
  expect(text).not.toMatch(/dolphin|harvest/i);
  await expect(page.getByRole('group', { name: 'Your tiles' })).toHaveCount(0);
});

test('picks up at the hand-off screen after a reload', async ({ page }) => {
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).click();
  // The turn is ready for typing once it has focused its heading.
  await expect(page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeFocused();
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Continue on one phone' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeVisible();
  await expect(page.getByText(/Sam played HARE/)).toBeAttached();
});

const themes = [
  { name: 'dark', colorScheme: 'dark', contrast: 'no-preference' },
  { name: 'high contrast', colorScheme: 'light', contrast: 'more' },
] as const;

for (const { name, colorScheme, contrast } of themes) {
  test(`has no WCAG 2.2 AA violations on a turn in the ${name} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, contrast });
    await startSample(page);
    await page.getByRole('button', { name: 'I’m Sam' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeFocused();
    await page.keyboard.type('hare');
    await expectNoAxeViolations(page);
  });
}

for (const { colorScheme, contrast } of [
  { colorScheme: 'light', contrast: 'no-preference' },
  ...themes,
] as const) {
  test(`has no WCAG 2.2 AA violations in carved wood, ${colorScheme}, contrast: ${contrast}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme, contrast });
    await page.addInitScript(() => {
      localStorage.setItem('2down:blocks', 'wood');
    });
    await startSample(page);
    await page.getByRole('button', { name: 'I’m Sam' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeFocused();
    await page.keyboard.type('hare');
    await expectNoAxeViolations(page);
  });
}

test('fits a turn on a 320 px screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const tile = await page.getByRole('button', { name: 'A', exact: true }).boundingBox();
  // Hand tiles stay thumb-sized; WCAG 2.2 asks for at least 24 by 24 CSS px.
  expect(tile?.width).toBeGreaterThanOrEqual(44);
});

/** How far the hint row sits above the keys. Below zero, it's behind them. */
const hintRowClear = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector('.word-input--open .word-cells');
    const keys = document.querySelector('.controls');
    if (!row || !keys) throw new Error('No hint row');
    return keys.getBoundingClientRect().top - row.getBoundingClientRect().bottom;
  });

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`brings the hint row up from behind the keys late in a game, motion: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    // An iPhone 15 in Safari, with its bars showing.
    await page.setViewportSize({ width: 393, height: 659 });
    await startSample(page);
    for (const [player, word] of [
      ['Sam', 'hare'],
      ['Maya', 'hold'],
      ['Sam', 'stove'],
      ['Maya', 'polar'],
      ['Sam', 'vest'],
    ] as const) {
      await startTurn(page, player);
      await page.keyboard.type(word);
      await page.keyboard.press('Enter');
    }
    await startTurn(page, 'Maya');
    await expect.poll(() => hintRowClear(page)).toBeGreaterThan(7.4);
    await settle(page);

    // So the first letter moves nothing.
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(0);
    await page.keyboard.type('l');
    await expect(page.getByRole('button', { name: /^Hint for Sam: / })).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(y, 0);

    // It comes up when you switch to it, too.
    await page.getByRole('button', { name: 'Guess yours' }).click();
    await page.evaluate(() => {
      scrollTo(0, 0);
    });
    await page.getByRole('button', { name: 'Hint for Sam', exact: true }).click();
    await expect.poll(() => hintRowClear(page)).toBeGreaterThan(7.4);
  });
}

/** How many blocks a hint's landing makes jump, counted as the turn opens. */
const jumping = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((a) => {
        const effect = a.effect;
        return (
          effect instanceof KeyframeEffect &&
          effect.target?.matches('.key, .tile, .back-block') &&
          effect.getKeyframes().some((k) => 'translate' in k)
        );
      }).length,
  );

for (const [hint, jumps, reducedMotion] of [
  ['carve', true, 'no-preference'],
  ['stove', false, 'no-preference'],
  ['carve', false, 'reduce'],
] as const) {
  test(`lands ${hint.toUpperCase()} ${jumps ? 'hard' : 'softly'}, motion: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await startSample(page);
    await startTurn(page, 'Sam');
    await page.keyboard.type(hint);
    await page.keyboard.press('Enter');
    await startTurn(page, 'Maya');
    const count = await jumping(page);
    if (jumps) expect(count).toBeGreaterThan(20);
    else expect(count).toBe(0);

    // Typing doesn't wait for it, and it all ends up in place.
    await page.keyboard.type('hold');
    await expect(page.getByRole('button', { name: 'Play HOLD' })).toBeVisible();
    await settle(page);
    const row = page.locator('[data-row="0"] .tile');
    await expect(row).toHaveText(Array.from(hint.toUpperCase()));
    for (const tile of await row.all()) await expect(tile).toHaveCSS('transform', 'none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
}

test('starts fresh instead of breaking on a game saved by an older version', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await page.goto('/');
  // The first build saved board games as version 1.
  await page.evaluate(() => {
    localStorage.setItem(
      '2down:game:2026-12-18',
      JSON.stringify({ version: 1, date: '2026-12-18', gaveUp: false, state: { turns: [{}] } }),
    );
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Same room? One phone' })).toBeVisible();
});

test('says what a turn is until each player has had one, and keeps How to play in the menu', async ({
  page,
}) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  await expect(page.getByText('Give Maya a hint, or guess your word.')).toBeVisible();
  await page.keyboard.type('hare');

  const menu = page.getByRole('button', { name: 'Menu' });
  await menu.click();
  await page.getByRole('button', { name: 'How to play' }).click();
  const sheet = page.getByRole('dialog', { name: 'How to play' });
  await expect(sheet).toContainText('What you see');
  await expectNoAxeViolations(page);
  // The keys aren't the game's while the sheet is up.
  await page.keyboard.press('Backspace');
  await page.keyboard.press('s');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(menu).toBeFocused();
  await expect(page.getByRole('button', { name: 'Play HARE' })).toBeVisible();
  await page.getByRole('button', { name: 'Play HARE' }).click();

  // The second player on this phone is new to it too.
  await startTurn(page, 'Maya');
  await expect(page.getByText('Give Sam a hint, or guess your word.')).toBeVisible();
  await page.keyboard.type('hold');
  await page.keyboard.press('Enter');

  await startTurn(page, 'Sam');
  await expect(page.getByText(/or guess your word/)).toHaveCount(0);
});
