import { test, type Page } from '@playwright/test';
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
