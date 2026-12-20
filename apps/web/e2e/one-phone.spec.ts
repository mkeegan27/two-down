import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * The ruleset's sample game. Sam (seat 1, who goes first on puzzle 1) solves
 * DOLPHIN and holds HARVEST + OUNC; Mike (seat 2) solves HARVEST and holds
 * DOLPHIN + EARS. The real API checks the words; only the puzzle is swapped in.
 */
const SAMPLE = {
  date: '2026-12-18',
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ],
};

/** Waits for every screen, tile and key animation to finish. */
async function settle(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

async function expectNoAxeViolations(page: Page) {
  // Mid-motion, keys overlap and screens are see-through; check where they land.
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** Opens the app on test puzzle 1 with the sample swapped in, and names the players. */
async function startSample(page: Page, puzzle: typeof SAMPLE = SAMPLE) {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await page.route('**/api/puzzle/*', (route) => route.fulfill({ json: puzzle }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Play on one phone' }).click();
  await page.getByLabel(/First player/).fill('Sam');
  await page.getByLabel(/Second player/).fill('Mike');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Sam' }),
  ).toBeFocused();
}

/** Keyboard only: focus a control and press it with Enter. */
async function press(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name }).focus();
  await page.keyboard.press('Enter');
}

/** Hands the phone over by keyboard and waits for the turn to open on its heading. */
async function startTurn(page: Page, player: string) {
  // The hand-off screen focuses its heading as it opens; wait for that first.
  await expect(
    page.getByRole('heading', { level: 1, name: `Pass the phone to ${player}` }),
  ).toBeFocused();
  await press(page, `I’m ${player}`);
  await expect(page.getByRole('heading', { level: 1, name: `${player}’s turn` })).toBeFocused();
}

test('plays the ruleset sample to 5 of 9 by keyboard alone', async ({ page }) => {
  await startSample(page);
  await expectNoAxeViolations(page);

  // Turn 1, Sam types HARE as a hint for Mike's word, HARVEST.
  await startTurn(page, 'Sam');
  await page.keyboard.type('hare');
  await expect(
    page.getByRole('button', {
      name: 'Hint for Mike: HARE: H right spot, A right spot, R right spot, E in the word.',
    }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Enter');

  // Turn 2, Mike hears Sam's hint, sees it as a row, and hints HOLD for DOLPHIN.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await startTurn(page, 'Mike');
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
    'Mike played HOLD. H in the word, O right spot, L right spot, D in the word. Your turn.',
  );
  await expect(page.getByRole('list', { name: 'Hints you gave Mike' })).toMatchAriaSnapshot(`
    - list "Hints you gave Mike":
      - listitem: "HARE: H right spot, A right spot, R right spot, E in the word."
  `);
  await page.keyboard.type('stove');
  await expect(page.getByRole('button', { name: 'Play STOVE' })).toBeVisible();
  await page.keyboard.press('Enter');

  // Turn 4, Mike moves to his own word, sees what the hints say, and guesses HARVEST.
  await startTurn(page, 'Mike');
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
  await expect(page.getByText('Mike guessed HARVEST. Solved!')).toBeAttached();

  // Turn 5: Mike has solved, so Sam's keys start on Sam's own word.
  await startTurn(page, 'Sam');
  await expect(page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await page.keyboard.type('dolphin');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeFocused();
  await expect(page.getByText('5 of 9 turns.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Turn by turn' })).toMatchAriaSnapshot(`
    - heading "Turn by turn" [level=2]
    - list:
      - listitem: Sam played HARE. H right spot, A right spot, R right spot, E in the word.
      - listitem: Mike played HOLD. H in the word, O right spot, L right spot, D in the word.
      - listitem: Sam played STOVE. S in the word, T in the word, O not in the word, V right spot, E right spot.
      - listitem: Mike guessed HARVEST. Solved!
      - listitem: Sam guessed DOLPHIN. Solved!
  `);
  await expectNoAxeViolations(page);

  // Which dot is whose, for reading the card.
  await expect(page.getByText('Sam is the purple dot, Mike is blue.')).toBeAttached();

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
      '',
      '🟣 🟩🟩🟩🟧',
      '🔵 🟧🟩🟩🟧',
      '🟣 🟧🟧⬜🟩🟩',
      '🔵 ✅',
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
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();

  // Mike's tiles are all there; Sam's come back on Sam's next turn.
  await page.getByRole('button', { name: 'I’m Mike' }).tap();
  // Eleven tiles, plus the delete key, in two rows of 6.
  await expect(tiles.getByRole('button')).toHaveCount(12);
  expect(await handRows(page)).toBe(2);

  // Tapping Mike's own row of slots swaps the tiles for A to Z.
  await page.getByRole('button', { name: /^Guess your word/ }).tap();
  await expect(page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await expect(tiles).toHaveCount(0);
});

test('holding delete takes the whole hint back; a tap takes one', async ({ page }) => {
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).tap();

  const tiles = page.getByRole('group', { name: 'Your tiles' });
  for (const letter of 'HARE') await tiles.getByRole('button', { name: letter, exact: true }).tap();
  const del = page.getByRole('button', { name: 'Delete last letter, hold to clear' });
  await del.tap();
  await expect(page.getByRole('button', { name: 'Play HAR' })).toBeVisible();

  // Let go early and it's just a tap.
  await del.hover();
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Play HA' })).toBeVisible();

  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  await expect(page.getByRole('status').filter({ hasText: 'Hint cleared' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play hint' })).toBeVisible();
  await expect(tiles.getByRole('button')).toHaveCount(12);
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
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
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
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Continue on one phone' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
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
  await expect(page.getByRole('button', { name: 'Play on one phone' })).toBeVisible();
});
