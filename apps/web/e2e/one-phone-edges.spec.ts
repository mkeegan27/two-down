import { expect, test, type Page } from '@playwright/test';
import { applyMove, currentSeat, newGame, setLexicon, type GameState } from '@two-down/game';
import { opened, press, SAMPLE, startSample, startTurn, WIN } from './sample';

/** One phone, on a bad day: no signal, no storage, midnight, and a game that runs long. */

const turnOpen = (page: Page, player: string) =>
  expect(page.getByRole('heading', { level: 1, name: `${player}’s turn` })).toBeFocused();

/** The sample game after `misses` wrong guesses, as the phone would have saved it. */
function longGame(misses: number): GameState {
  const pool = [
    ['dolmens', 'doltish', 'doorman', 'dormant', 'dossier'],
    ['hardest', 'harness', 'harmful', 'harpoon', 'harshly'],
  ];
  const [first, second] = SAMPLE.words;
  if (!first || !second) throw new Error('no sample');
  let state = newGame({ words: [first, second] }, { firstSeat: 1, maxTurns: null });
  for (let i = 0; i < misses; i++) {
    const seat = currentSeat(state);
    const word = pool[seat - 1]?.[Math.floor(i / 2)] ?? '';
    const result = applyMove(state, seat, { kind: 'guess', word }, setLexicon([word]));
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  }
  return state;
}

test('keeps a hint when the word list can’t be reached, to play it again', async ({ page }) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  await page.route('**/api/words*', (route) => route.abort());
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText(
    'Couldn’t reach the word list. Check your connection and try again.',
  );
  await page.unroute('**/api/words*');
  await page.getByRole('button', { name: 'Play HARE' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeVisible();
});

test('says so when the day’s puzzle can’t be loaded, and starts once it can', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await page.route('**/api/puzzle/*', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: 'Same room? One phone' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Couldn’t load the daily. Check your connection and try again.',
  );
  await page.unroute('**/api/puzzle/*');
  await page.route('**/api/puzzle/*', (route) => route.fulfill({ json: SAMPLE }));
  await page.getByRole('button', { name: 'Start' }).click();
  // No names given: the game still knows who's who.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Player 1' }),
  ).toBeVisible();
});

test('plays with storage blocked, as in some private windows', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    for (const name of ['getItem', 'setItem', 'removeItem'] as const) {
      Storage.prototype[name] = blocked;
    }
  });
  await startSample(page);
  await startTurn(page, 'Sam');
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await startTurn(page, 'Maya');
  await expect(page.getByRole('list', { name: 'Hints from Sam' })).toBeVisible();
});

test('plays past 9 turns, passes for free after a solve, and scores the real total', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await page.goto('/');
  await page.evaluate((state) => {
    localStorage.setItem('2down:names', JSON.stringify(['Sam', 'Maya']));
    localStorage.setItem(
      '2down:game:2026-12-18',
      JSON.stringify({ version: 2, date: '2026-12-18', gaveUp: false, state }),
    );
  }, longGame(10));
  await page.reload();
  await page.getByRole('button', { name: 'Continue on one phone' }).click();

  await startTurn(page, 'Sam');
  // Nobody has solved, so there is nothing to pass for yet.
  await expect(page.getByRole('button', { name: 'Pass', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type('dolphin');
  await page.keyboard.press('Enter');
  await startTurn(page, 'Maya');
  await expect(page.getByRole('img', { name: 'Turn 12, past 9' })).toBeVisible();
  await page.getByRole('button', { name: 'Pass', exact: true }).click();
  await startTurn(page, 'Sam');
  // The pass used up no turn.
  await expect(page.getByRole('img', { name: 'Turn 12, past 9' })).toBeVisible();
  await page.getByRole('button', { name: 'Pass', exact: true }).click();
  await startTurn(page, 'Maya');
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type('harvest');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible(WIN);
  await expect(page.getByText('12 turns, 3 past the 9-turn cap.')).toBeVisible();
  await expect(page.locator('.share-card-score')).toHaveText('12/9');
});

test('leaves a game on screen at midnight alone, then moves on', async ({ page }) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  await page.keyboard.type('hare');
  // The phone sleeps through midnight and wakes the next morning.
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('button', { name: 'Play HARE' }).click();
  await startTurn(page, 'Maya');
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type('harvest');
  await page.keyboard.press('Enter');
  await startTurn(page, 'Sam');
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type('dolphin');
  await page.keyboard.press('Enter');

  // It's still the 18th's result, and leaving it opens the 19th.
  await expect(page.locator('.share-card-head')).toContainText('Test puzzle 1');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Saturday, Dec 19' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play on one phone' })).toBeVisible();
});

test('fits the longest hint a hand can spell on a 320 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startSample(page);
  await page.getByRole('button', { name: 'I’m Sam' }).click();
  await turnOpen(page, 'Sam');
  // Every tile in the hand: not a word, but the row has to hold it.
  await page.keyboard.type('harvestounc');
  await expect(page.getByRole('button', { name: 'Play HARVESTOUNC' })).toBeInViewport({ ratio: 1 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('HARVESTOUNC isn’t in the word list.');
});

test('leaves a game partway, and picks it up again at the hand-off', async ({ page }) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  await press(page, 'Back');
  await opened(page, '2 Down');
  await press(page, 'Continue on one phone');
  await opened(page, 'Pass the phone to Sam');
  await press(page, 'Back');
  await opened(page, '2 Down');
});

test('leaving while a move is being checked waits for it, and keeps it', async ({ page }) => {
  await startSample(page);
  await startTurn(page, 'Sam');
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/words**', async (route) => {
    await held;
    await route.continue();
  });
  await page.keyboard.type('hare');
  const asked = page.waitForRequest('**/api/words**');
  await page.keyboard.press('Enter');
  await asked;
  await press(page, 'Back');
  answer();
  await opened(page, '2 Down');
  await press(page, 'Continue on one phone');
  await opened(page, 'Pass the phone to Maya');
});

test('doesn’t say it’s checking a guess once the answer is showing', async ({ page }) => {
  await startSample(page);
  // Turning the tiles teal takes long enough that the button would otherwise say so.
  const said = async (player: string, word: string) => {
    await startTurn(page, player);
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type(word);
    await page.evaluate(() => {
      const words: string[] = [];
      Object.assign(window, { words });
      new MutationObserver(() => {
        const button = document.querySelector('.controls-go');
        if (button) words.push(button.textContent);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await page.keyboard.press('Enter');
  };
  const words = () => page.evaluate(() => (window as unknown as { words: string[] }).words);

  // The first word solved, then the one that wins.
  await said('Sam', 'dolphin');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Maya' }),
  ).toBeFocused();
  expect((await words()).join()).not.toContain('Checking');

  await said('Maya', 'harvest');
  await expect(page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeFocused(WIN);
  expect((await words()).join()).not.toContain('Checking');
});

test('keeps the way back clear of the status bar', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be given a status bar.');
  // iOS can stretch a Home Screen app up under it, after a trip to another app.
  const statusBar = 59;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: statusBar } });
  const back = page.getByRole('button', { name: 'Back' });
  const top = async () => (await back.boundingBox())?.y;

  await startSample(page);
  expect(await top()).toBeGreaterThanOrEqual(statusBar);
  await startTurn(page, 'Sam');
  expect(await top()).toBeGreaterThanOrEqual(statusBar);
});
