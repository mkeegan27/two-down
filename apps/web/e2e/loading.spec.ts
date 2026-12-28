import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  applyMove,
  teamStats,
  type GameSummary,
  newGame,
  viewFor,
  type GameState,
  type Move,
  type Puzzle,
  type TeamInfo,
} from '@two-down/game';
import { playedBefore, SAMPLE } from './sample';

const TEAM: TeamInfo = {
  id: 'sample',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: 'secret.invite',
  shortCode: null,
};

/** The sample game after `moves`, as Maya sees it. */
function viewAfter(...moves: Move[]) {
  let state: GameState = newGame(
    { words: [SAMPLE.words[0], SAMPLE.words[1]] as unknown as Puzzle['words'] },
    { firstSeat: 1, maxTurns: null },
  );
  for (const [i, move] of moves.entries()) {
    const played = applyMove(state, i % 2 === 0 ? 1 : 2, move, { isWord: () => true });
    if (!played.ok) throw new Error(played.error);
    state = played.state;
  }
  return viewFor(state, 2);
}

const FINISHED = viewAfter({ kind: 'guess', word: 'dolphin' }, { kind: 'guess', word: 'harvest' });

/** A server that knows this phone's team and today's game, until `hold` makes it stop answering. */
async function serve(page: Page, view: typeof FINISHED | null, team: TeamInfo = TEAM) {
  let held = false;
  const answer = (json: unknown) => async (route: { fulfill: (r: object) => Promise<void> }) => {
    // Left unanswered, like a connection that's slow to wake up.
    if (!held) await route.fulfill({ json });
  };
  await playedBefore(page);
  await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
  await page.route('**/api/teams', answer([team]));
  await page.route(
    '**/api/team/today?*',
    answer({ date: SAMPLE.date, view, yesterday: null, extra: null }),
  );
  return {
    hold: () => {
      held = true;
    },
  };
}

test('opens on the finished game at once, before the server answers', async ({ page }) => {
  const server = await serve(page, FINISHED);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Solved in 2 turns' })).toBeVisible();

  server.hold();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Solved in 2 turns' })).toBeVisible();
  await expect(page.getByText('Your word: HARVEST.')).toBeAttached();
  await expect(page.getByText('Your word', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Sam' })).toBeChecked();

  // The copy on the phone leaves out the code that lets someone take a seat.
  const kept = await page.evaluate(() => localStorage.getItem('2down:home'));
  expect(kept).toContain('sample');
  expect(kept).not.toContain('secret.invite');
});

test('leads with the extra games at once when today’s is over', async ({ page }) => {
  const server = await serve(page, FINISHED, { ...TEAM, extra: { open: null, left: 5 } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'See the daily' })).toBeVisible();

  server.hold();
  await page.reload();
  await expect(page.getByRole('button', { name: 'See the daily' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play again with Sam' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Play with Sam/ })).toHaveCount(0);
});

test('a new day never opens on yesterday’s words', async ({ page }) => {
  const server = await serve(page, FINISHED);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Solved in 2 turns' })).toBeVisible();

  server.hold();
  await page.clock.setFixedTime(new Date('2026-12-19T08:00:00'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play with Sam' })).toBeVisible();
  await expect(page.getByText('Checking your game…')).toBeVisible();
  await expect(page.locator('.word-so-far-row .blank--on')).toHaveCount(7);
  await expect(page.locator('.word-so-far-row')).toHaveText('');
});

test('says it’s loading, not who to play with, until it knows', async ({ page }) => {
  const server = await serve(page, null);
  server.hold();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Loading…' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Play on two phones' })).toHaveCount(0);
});

/** Something to wait for, and the way to end the wait. */
function answerLater() {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  return { answer, answered };
}

test('covers what it’s waiting for, then shows it without moving the page', async ({ page }) => {
  // The narrowest phone, where a long button or line would wrap and push the rest down.
  await page.setViewportSize({ width: 320, height: 568 });
  const { answer, answered } = answerLater();
  await serve(page, FINISHED);
  await page.route('**/api/teams', async (route) => {
    await answered;
    await route.fulfill({ json: [TEAM] });
  });
  await page.goto('/');
  const row = page.locator('.word-so-far-row');
  await expect(row.locator('.blank--on')).toHaveCount(7);
  const before = await row.boundingBox();
  const below = page.getByRole('button', { name: 'Play on one phone' });
  const belowBefore = await below.boundingBox();

  answer();
  await expect(page.getByRole('heading', { name: 'Solved in 2 turns' })).toBeVisible();
  await expect(row.locator('.blank--on')).toHaveCount(0);
  expect(await row.boundingBox()).toEqual(before);
  expect(await below.boundingBox()).toEqual(belowBefore);
});

test('offers to try again when it can’t find out who to play with', async ({ page }) => {
  await serve(page, null);
  let offline = true;
  await page.route('**/api/teams', (route) =>
    offline ? route.abort() : route.fulfill({ json: [TEAM] }),
  );
  await page.goto('/');
  await expect(page.getByText('Couldn’t reach 2 Down. Check your connection.')).toBeVisible();

  offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Play with Sam' })).toBeVisible();
});

test('stats hold every number’s place, and open on the last ones next time', async ({ page }) => {
  const { answer, answered } = answerLater();
  await serve(page, FINISHED);
  const wins: GameSummary[] = [4, 6, 6].map((turns, i) => ({
    date: `2026-12-${15 + i}`,
    result: 'won',
    turns,
    solvedOn: { 1: turns, 2: turns - 1 },
    misses: { 1: 0, 2: 0 },
    hints: { 1: 2, 2: 2 },
    best: null,
  }));
  await page.route('**/api/team/stats?*', async (route) => {
    await answered;
    await route.fulfill({ json: { ...teamStats(wins, SAMPLE.date), bestHint: null } });
  });
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({ json: { games: [], more: null } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Your games' }).click();
  await page.getByRole('button', { name: 'All stats' }).click();
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.blank--on')).toHaveCount(14);
  const table = page.locator('.player-numbers');
  const before = await table.boundingBox();

  answer();
  await expect(page.getByRole('table', { name: 'Each of you' })).toBeVisible();
  await expect(page.locator('.blank--on')).toHaveCount(0);
  expect(await table.boundingBox()).toEqual(before);

  // The next time, even with no answer at all.
  await page.route('**/api/team/stats?*', () => undefined);
  await page.reload();
  await page.getByRole('button', { name: 'Your games' }).click();
  await page.getByRole('button', { name: 'All stats' }).click();
  await expect(page.getByRole('button', { name: 'Turn 5: you 2, Sam 0' })).toBeVisible();
  await expect(page.locator('.blank--on')).toHaveCount(0);
});

test('a tapped button stays down until there’s an answer', async ({ page }) => {
  const server = await serve(page, null);
  await page.goto('/');
  const play = page.getByRole('button', { name: 'Play with Sam' });
  await expect(play).toBeVisible();
  server.hold();
  await play.click();
  const going = page.getByRole('button', { name: 'Opening your game' });
  await expect(going).toBeDisabled();
  await expect(going).toHaveClass(/button--going/);
});

test('a tapped button keeps its look, and its words unless it takes a while', async ({ page }) => {
  // Someone who has cleared a word of Down to one, on Sam's turn: both buttons are plain.
  await page.addInitScript(() => {
    localStorage.setItem(
      '2down:down-to-one',
      JSON.stringify({
        version: 1,
        words: [{ id: '1', word: 'dolphin', bests: [['hold']] }],
        next: { id: '2', word: 'harvest' },
      }),
    );
  });
  const server = await serve(page, viewAfter());
  await page.goto('/');
  const play = page.locator('.today-card .button--big');
  await expect(play).toHaveText('See your game');
  const look = () =>
    page.locator('.today-card .button--big, .solo-row .button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const { backgroundColor, borderColor, color } = getComputedStyle(button);
        return { backgroundColor, borderColor, color };
      }),
    );
  const before = await look();
  server.hold();
  // The look half a second after the tap, timed in the page so a slow test machine can't be late.
  await play.evaluate((button: HTMLElement) => {
    button.click();
    setTimeout(() => (button.dataset.words = button.textContent), 500);
  });
  await expect(play).toHaveClass(/button--going/);
  expect(await look()).toEqual(before);
  await expect(play).toHaveAttribute('data-words', 'See your game');
  await expect(play).toHaveText('Opening your game');
});

/**
 * Presses a button and lets go, as a phone does: the press ends, and the tap comes a couple of
 * frames later. Returns how far down `block` was in each frame until the next screen came.
 */
async function framesOfTap(page: Page, button: Locator, block = button): Promise<number[]> {
  await button.hover();
  const frames = await block.evaluateHandle((el) => {
    const seen: number[] = [];
    const look = () => {
      if (!el.isConnected) return;
      seen.push(new DOMMatrix(getComputedStyle(el).transform).m42);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    window.addEventListener(
      'click',
      (event) => {
        event.stopImmediatePropagation();
        event.preventDefault();
        const tapped = (event.target as Element).closest('button');
        setTimeout(() => tapped?.click(), 34);
      },
      { capture: true, once: true },
    );
    return seen;
  });
  await page.mouse.down();
  await expect.poll(async () => (await frames.jsonValue()).at(-1)).toBeGreaterThan(0);
  await page.mouse.up();
  await expect(block).not.toBeAttached();
  return frames.jsonValue();
}

test('a tapped button goes down once, and stays down until the next screen', async ({ page }) => {
  const goesDownOnce = (frames: number[]) => {
    const down = frames.slice(frames.findIndex((y) => y > 0));
    expect(down.length).toBeGreaterThan(2);
    expect(new Set(down).size, `it moved: ${down.join(', ')}`).toBe(1);
  };
  await page.goto('/');
  // One that opens a screen itself, one that may have to ask the server first, and Back.
  goesDownOnce(await framesOfTap(page, page.getByRole('button', { name: 'Try it on your own' })));
  const back = page.getByRole('button', { name: 'Back' });
  goesDownOnce(await framesOfTap(page, back, back.locator('.back-block')));
  const start = page.getByRole('button', { name: 'Start a game with a friend' });
  goesDownOnce(await framesOfTap(page, start));
});

test('a tap while screens are still changing isn’t lost', async ({ page }) => {
  await page.addInitScript(() => {
    // Mid-change, a finger comes down on nothing, and then Safari on iPhone sends no click at all.
    let onNothing = false;
    const listen = { capture: true };
    window.addEventListener(
      'pointerdown',
      (event) => (onNothing = event.target === document.documentElement),
      listen,
    );
    window.addEventListener(
      'click',
      (event) => {
        if (event.isTrusted && onNothing) event.stopImmediatePropagation();
      },
      listen,
    );
  });
  await serve(page, FINISHED);
  await page.goto('/');
  await page.evaluate(() => {
    const slowly = new CSSStyleSheet();
    slowly.replaceSync('::view-transition-new(root) { animation-duration: 20s !important; }');
    document.adoptedStyleSheets = [slowly];
  });
  await page.getByRole('button', { name: 'Join with a code' }).tap();
  const back = page.getByRole('button', { name: 'Back' });
  await expect(back).toBeAttached();
  const box = await back.boundingBox();
  if (!box) throw new Error('No Back button');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('button', { name: 'Join with a code' })).toBeVisible();
});

test('a link into a game doesn’t show the start screen on the way', async ({ page }) => {
  const server = await serve(page, null);
  server.hold();
  await page.goto('/play/sample');
  await expect(page.getByText('Opening your game')).toBeVisible();
  await expect(page.getByText('Your word so far')).toHaveCount(0);
});
