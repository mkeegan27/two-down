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

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** Opens the app on test puzzle 1 with the sample swapped in, and names the players. */
async function startSample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await page.route('**/api/puzzle/*', (route) => route.fulfill({ json: SAMPLE }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Play' }).click();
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
  await press(page, `Start ${player}’s turn`);
  await expect(page.getByRole('heading', { level: 1, name: `${player}’s turn` })).toBeFocused();
}

const cursor = (page: Page) => page.locator('[role="gridcell"][tabindex="0"]');

/** Moves the board cursor to a square (0-based) and the typing direction, by arrow keys alone. */
async function goTo(page: Page, row: number, col: number, direction: 'across' | 'down') {
  await cursor(page).focus();
  for (let i = 0; i < 40; i++) {
    const label = (await cursor(page).getAttribute('aria-label')) ?? '';
    const [, r, c] = /^Row (\d+), column (\d+)/.exec(label) ?? [];
    const dr = row + 1 - Number(r);
    const dc = col + 1 - Number(c);
    if (dr === 0 && dc === 0) break;
    if (dc !== 0) await page.keyboard.press(dc > 0 ? 'ArrowRight' : 'ArrowLeft');
    else await page.keyboard.press(dr > 0 ? 'ArrowDown' : 'ArrowUp');
  }
  const button = page.getByRole('button', { name: /^(Across|Down)$/ });
  if (!(await button.textContent())?.toLowerCase().includes(direction)) {
    await page.keyboard.press('Space');
  }
  await expect(cursor(page)).toBeFocused();
}

test('plays the ruleset sample to 5 of 9 by keyboard alone', async ({ page }) => {
  await startSample(page);
  await expectNoAxeViolations(page);

  // Turn 1, Sam: HARE across from row 5, column 3.
  await startTurn(page, 'Sam');
  await goTo(page, 4, 2, 'across');
  await page.keyboard.type('hare');
  await expect(page.locator('#hint-status')).toHaveText(
    'HARE, across: 3 right spot, 1 in the word.',
  );
  await expectNoAxeViolations(page);
  await page.keyboard.press('Enter');

  // Turn 2, Mike hears what Sam did, then plays HOLD down through Sam's H.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await startTurn(page, 'Mike');
  await expect(page.getByRole('status')).toHaveText(
    'Sam played HARE, across from row 5, column 3. H right spot, A right spot, R right spot, E in the word. Your turn.',
  );
  await goTo(page, 5, 2, 'down');
  await page.keyboard.type('old');
  await page.keyboard.press('Enter');

  // Turn 3, Sam: STOVE down onto the E.
  await startTurn(page, 'Sam');
  await expect(page.getByRole('status')).toHaveText(
    'Mike played HOLD, down from row 5, column 3. O right spot, L right spot, D in the word. Your turn.',
  );
  await goTo(page, 0, 5, 'down');
  await page.keyboard.type('stov');
  await expect(page.locator('#hint-status')).toHaveText(
    'STOVE, down: 1 right spot, 2 in the word, 1 not in the word.',
  );
  await page.keyboard.press('Enter');

  // Turn 4, Mike guesses HARVEST; turn 5, Sam guesses DOLPHIN.
  await startTurn(page, 'Mike');
  await page.getByLabel(/Guess your word/).focus();
  await page.keyboard.type('harvest');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Mike guessed HARVEST. Solved!')).toBeVisible();
  await startTurn(page, 'Sam');
  await page.getByLabel(/Guess your word/).focus();
  await page.keyboard.type('dolphin');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeFocused();
  await expect(page.getByText('5 of 9 turns.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Turn by turn' })).toMatchAriaSnapshot(`
    - heading "Turn by turn" [level=2]
    - list:
      - listitem: Sam played HARE, across from row 5, column 3. H right spot, A right spot, R right spot, E in the word.
      - listitem: Mike played HOLD, down from row 5, column 3. O right spot, L right spot, D in the word.
      - listitem: Sam played STOVE, down from row 1, column 6. S in the word, T in the word, O not in the word, V right spot.
      - listitem: Mike guessed HARVEST. Solved!
      - listitem: Sam guessed DOLPHIN. Solved!
  `);
  await expectNoAxeViolations(page);
});

test('builds a hint by tapping squares and tiles, and a refused one costs nothing', async ({
  page,
}) => {
  await startSample(page);
  await page.getByRole('button', { name: 'Start Sam’s turn' }).tap();

  await page.getByRole('gridcell', { name: 'Row 5, column 3, empty' }).tap();
  for (const letter of 'HC') {
    await page.getByRole('button', { name: letter, exact: true }).tap();
  }
  await expect(
    page.getByRole('gridcell', { name: 'Row 5, column 4, C, not played yet' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Play word' }).tap();
  await expect(page.locator('#hint-status')).toHaveText('HC isn’t in the word list.');
  await expect(page.getByText('Turn 1 of 9')).toBeVisible();

  // Tapping a pending tile takes it back; then finish HARE.
  await page.getByRole('gridcell', { name: 'Row 5, column 4, C, not played yet' }).tap();
  for (const letter of 'ARE') {
    await page.getByRole('button', { name: letter, exact: true }).tap();
  }
  await page.getByRole('button', { name: 'Play word' }).tap();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();
});

test('keeps private things off the hand-off screen', async ({ page }) => {
  await startSample(page);
  const text = (await page.locator('main').textContent()) ?? '';
  expect(text).not.toMatch(/dolphin|harvest/i);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Your tiles' })).toHaveCount(0);
});

test('picks up at the hand-off screen after a reload', async ({ page }) => {
  await startSample(page);
  await page.getByRole('button', { name: 'Start Sam’s turn' }).click();
  await page.getByRole('gridcell', { name: 'Row 5, column 3, empty' }).click();
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Mike' }),
  ).toBeVisible();
  await expect(page.getByText(/Sam played HARE/)).toBeVisible();
});

const themes = [
  { name: 'dark', colorScheme: 'dark', contrast: 'no-preference' },
  { name: 'high contrast', colorScheme: 'light', contrast: 'more' },
] as const;

for (const { name, colorScheme, contrast } of themes) {
  test(`has no WCAG 2.2 AA violations on a turn in the ${name} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, contrast });
    await startSample(page);
    await page.getByRole('button', { name: 'Start Sam’s turn' }).click();
    await page.getByRole('gridcell', { name: 'Row 5, column 3, empty' }).click();
    await page.keyboard.type('hare');
    await expectNoAxeViolations(page);
  });
}

test('fits a turn on a 320 px screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startSample(page);
  await page.getByRole('button', { name: 'Start Sam’s turn' }).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const square = await page.getByRole('gridcell').first().boundingBox();
  // WCAG 2.2 target size: at least 24 by 24 CSS px.
  expect(square?.width).toBeGreaterThanOrEqual(24);
});
