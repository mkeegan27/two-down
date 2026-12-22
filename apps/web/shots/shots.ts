import { test, type Page } from '@playwright/test';
import { addDays, applyMove, colorWord, newGame, viewFor, type Puzzle } from '@two-down/game';
import { playedBefore, SAMPLE, settle, startSample, startTurn } from '../e2e/sample';

/**
 * Screenshots of the main screens, light and dark, saved to `shots/out/`.
 * They always show the ruleset's sample game, never a daily puzzle.
 *
 *   pnpm shots                  every screen
 *   pnpm shots -g guess         one screen, light and dark
 *   pnpm shots -g "guess dark"  one picture
 *   SHARP=1 pnpm shots          full phone resolution, for showing to people
 *
 * To picture something new, add a screen below: play to it, then stop.
 */
const screens: Record<string, (page: Page) => Promise<void>> = {
  first: async (page) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Start a game with a friend' }).waitFor();
  },
  solo: async (page) => {
    await openSolo(page);
    await page.keyboard.type('panca');
  },
  solohint: async (page) => {
    await openSolo(page);
    await page.keyboard.type('pancake');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Got it. Now you give the hint' }).waitFor();
    await page.keyboard.type('coast');
  },
  solodone: async (page) => {
    await openSolo(page);
    await page.keyboard.type('pancake');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Got it. Now you give the hint' }).waitFor();
    await page.keyboard.type('coast');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: /^That’s the game/ }).waitFor();
  },
  start: async (page) => {
    await playedBefore(page);
    await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
    await page.goto('/');
    await page.getByRole('button', { name: 'Play on one phone' }).waitFor();
  },
  handoff: async (page) => {
    await startSample(page);
    await play(page, 'Sam', 'hare');
    await page.getByRole('heading', { name: 'Pass the phone to Mike' }).waitFor();
  },
  hint: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Mike');
    await page.keyboard.type('hold');
  },
  missed: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Mike');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harness');
    await page.keyboard.press('Enter');
    await startTurn(page, 'Sam');
    await page.keyboard.type('dol');
  },
  ownmiss: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Mike');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harness');
    await page.keyboard.press('Enter');
    await play(page, 'Sam', 'vest');
    await startTurn(page, 'Mike');
  },
  results: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Mike');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harvest');
    await page.keyboard.press('Enter');
    await play(page, 'Sam', 'dolphin');
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
  },
  inapp: async (page) => {
    await page.addInitScript(() => {
      const ua = `${navigator.userAgent} Reddit/2026.1`;
      Object.defineProperty(navigator, 'userAgent', { get: () => ua });
    });
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Sam', name: null, practice: false } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Sam invited you' }).waitFor();
  },
  firsthint: async (page) => {
    await openFirstHint(page);
  },
  sendhint: async (page) => {
    await openFirstHint(page);
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Now send it' }).waitFor();
    await page.getByLabel('Your name').fill('Sam');
  },
  hintsent: async (page) => {
    await openFirstHint(page);
    await page.route('**/api/team', (route) => route.fulfill({ json: OPENED_TEAM }));
    // The sample team isn't on the server, so its game room stays quiet.
    await page.routeWebSocket(/\/api\/room/, () => undefined);
    await page.keyboard.press('Enter');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Send to a friend' }).click();
    await page.getByRole('heading', { name: 'Your hint is on its way' }).waitFor();
  },
  hintinvite: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Sam', name: null, hint: OPENING_HINT, length: 7 } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Sam left you a hint' }).waitFor();
  },
  waiting: async (page) => {
    await openLive(page);
    await page.keyboard.type('polar');
  },
  homescreen: async (page) => {
    await openLive(page);
    await page.getByRole('button', { name: 'Notify me when Sam plays' }).click();
    await page.getByRole('heading', { name: 'Know when it’s your turn' }).waitFor();
  },
  yesterday: async (page) => {
    await startLive(page, addDays(SAMPLE.date, 1));
    await page.getByRole('heading', { name: 'Yesterday’s with Sam' }).waitFor();
  },
  notfound: async (page) => {
    await page.goto('/nowhere');
    await page.getByRole('heading', { name: 'Page not found' }).waitFor();
  },
  badlink: async (page) => {
    await page.goto('/join/%E0%A4%A');
    await page.getByRole('heading', { name: 'This link doesn’t work' }).waitFor();
  },
  ownlink: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Sam', name: null, own: true } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'This is your own invite' }).waitFor();
  },
  guess: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Mike');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harv');
  },
};

/** The sample game as Sam opens it. */
const opened = newGame(
  { words: [SAMPLE.words[0], SAMPLE.words[1]] as unknown as Puzzle['words'] },
  { firstSeat: 1, maxTurns: null },
);
const HINT = 'stove';
const played = applyMove(opened, 1, { kind: 'hint', word: HINT }, { isWord: () => true });
const OPENING_HINT = { word: HINT, colors: colorWord(HINT, SAMPLE.words[1]?.word ?? '') };
const OPENED_TEAM = {
  id: 'sample',
  seat: 1,
  names: { 1: 'Sam', 2: null },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: 'sample.invite',
  shortCode: null,
  hint: OPENING_HINT,
};

/** The sample game on Mike's phone, after a hint each, with Sam away. */
const answered =
  played.ok && applyMove(played.state, 2, { kind: 'hint', word: 'hold' }, { isWord: () => true });
const LIVE_VIEW = viewFor(answered && answered.ok ? answered.state : opened, 2);

/** The start screen on `day`, for a team whose game on the sample day is unfinished. */
async function startLive(page: Page, day: string) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await page.clock.setFixedTime(new Date(`${day}T08:00:00`));
  const names = { 1: 'Sam', 2: 'Mike' };
  const team = { ...OPENED_TEAM, seat: 2, names, today: day, invite: null, hint: undefined };
  const isToday = day === SAMPLE.date;
  await page.route('**/api/teams', (route) => route.fulfill({ json: [team] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: {
        date: day,
        view: isToday ? LIVE_VIEW : null,
        yesterday: isToday ? null : { date: SAMPLE.date, view: LIVE_VIEW },
      },
    }),
  );
  await page.routeWebSocket(/\/api\/room/, (ws) => {
    ws.send(
      JSON.stringify({
        type: 'view',
        date: SAMPLE.date,
        view: LIVE_VIEW,
        team: { names, online: { 1: false, 2: true } },
        revealAsk: null,
        notified: false,
      }),
    );
  });
  await page.goto('/');
}

async function openLive(page: Page) {
  await startLive(page, SAMPLE.date);
  await page.getByRole('button', { name: 'Play with Sam' }).click();
  await page.getByRole('heading', { name: 'Sam’s turn' }).waitFor();
}

/** Spells the first hint of the sample game, on a phone with a share sheet. */
async function openFirstHint(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await page.route('**/api/opening?*', (route) =>
    route.fulfill({
      json: {
        date: SAMPLE.date,
        view: viewFor(
          route.request().url().includes('hint=') && played.ok ? played.state : opened,
          1,
        ),
      },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await page.getByRole('heading', { name: 'Start with a hint' }).waitFor();
  await page.keyboard.type(HINT);
}

async function openSolo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  await page.getByRole('heading', { name: 'Two hints are in' }).waitFor();
}

async function play(page: Page, player: string, word: string) {
  await startTurn(page, player);
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

async function playThreeHints(page: Page) {
  await startSample(page);
  await play(page, 'Sam', 'hare');
  await play(page, 'Mike', 'hold');
  await play(page, 'Sam', 'stove');
}

for (const [name, open] of Object.entries(screens)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${name} ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await open(page);
      await settle(page);
      await page.screenshot({
        path: `${import.meta.dirname}/out/${name}-${colorScheme}.png`,
        scale: process.env.SHARP ? 'device' : 'css',
      });
    });
  }
}
