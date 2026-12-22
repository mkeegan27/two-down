import { expect, test, type Page } from '@playwright/test';
import {
  applyMove,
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
  await expect(page.getByText('Solved together in 2 turns.')).toBeVisible();

  server.hold();
  await page.reload();
  await expect(page.getByText('Solved together in 2 turns.')).toBeVisible();
  await expect(page.getByText('Your word: HARVEST.')).toBeAttached();
  await expect(page.getByRole('radio', { name: 'Sam' })).toBeChecked();

  // The copy on the phone leaves out the code that lets someone take a seat.
  const kept = await page.evaluate(() => localStorage.getItem('2down:home'));
  expect(kept).toContain('sample');
  expect(kept).not.toContain('secret.invite');
});

test('leads with the extra games at once when today’s is over', async ({ page }) => {
  const server = await serve(page, FINISHED, { ...TEAM, extra: { open: null, left: 5 } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'See game' })).toBeVisible();

  server.hold();
  await page.reload();
  await expect(page.getByRole('button', { name: 'See game' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play an extra game' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Play|See today’s game) with Sam/ })).toHaveCount(
    0,
  );
});

test('a new day never opens on yesterday’s words', async ({ page }) => {
  const server = await serve(page, FINISHED);
  await page.goto('/');
  await expect(page.getByText('Solved together in 2 turns.')).toBeVisible();

  server.hold();
  await page.clock.setFixedTime(new Date('2026-12-19T08:00:00'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play with Sam' })).toBeVisible();
  await expect(page.getByText('Checking today’s game…')).toBeVisible();
  await expect(page.getByText('0 of 7 letters found')).toBeAttached();
});

test('says it’s loading, not who to play with, until it knows', async ({ page }) => {
  const server = await serve(page, null);
  server.hold();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Loading…' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Play on two phones' })).toHaveCount(0);
});

test('a link into a game doesn’t show the start screen on the way', async ({ page }) => {
  const server = await serve(page, null);
  server.hold();
  await page.goto('/play/sample');
  await expect(page.getByRole('heading', { name: 'Opening your game…' })).toBeVisible();
  await expect(page.getByText('Your word so far')).toHaveCount(0);
});
