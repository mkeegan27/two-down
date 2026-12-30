import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { colorWord, type GameState } from '@two-down/game';
import { dissolves, opened, press, realWord, startBot, WIN } from './sample';

/** Games on your own with the bot: played on this phone, and never on the server. */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** The game as the phone keeps it. */
const saved = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem('2down:bot') ?? 'null') as {
          game: { n: number; state: GameState };
        }
      ).game,
  );
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const guessOwn = async (page: Page, word: string) => {
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
};

test('someone new goes from the solo round into a whole game with the bot', async ({ page }) => {
  test.setTimeout(120_000);
  const asked: string[] = [];
  const counted: unknown[] = [];
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    asked.push(pathname);
    if (pathname === '/api/bot-game') counted.push(r.postDataJSON());
  });
  page.on('websocket', () => asked.push('websocket'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  await opened(page, 'Two hints are in');
  await page.keyboard.type('pancake');
  await page.keyboard.press('Enter');
  await opened(page, 'Got it. Now you give the hint');
  await page.keyboard.type('coast');
  await page.keyboard.press('Enter');
  // Their partner's guess plays out before the win does.
  await page.getByText('Solved: CUSTARD.').waitFor({ state: 'attached' });
  const bot = page.getByRole('button', { name: 'Play a game with a bot' });
  await expect(bot).toBeVisible(WIN);
  const dissolved = await dissolves(page);
  await bot.click();

  // The bot goes first, a letter at a time. Then it's a turn like any other, with nothing guided.
  await opened(page, 'Bot’s turn');
  await expect(page.getByRole('button', { name: 'Bot is playing…' })).toBeVisible();
  await expect(title(page)).toHaveText('Your turn', { timeout: 15_000 });
  // The round's last screen went straight to the board, which stayed up as the bot's letters landed.
  expect(await dissolved()).toEqual([['That’s the game. Now play it for real', 'Bot’s turn']]);
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible();
  await expectNoAxeViolations(page);
  let { state } = await saved(page);
  expect(state.turns).toHaveLength(1);
  await page
    .getByRole('button', { name: /^Hint for Bot/ })
    .first()
    .click();
  await page.keyboard.type(await realWord(page, state.hands[1]));
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Bot’s turn');

  await expect(title(page)).toHaveText('Your turn', { timeout: 15_000 });
  await guessOwn(page, state.puzzle.words[0].word);
  await expect(title(page)).toHaveText('Bot’s turn');

  // From here on it's only the bot's word. It gets there in the end.
  for (let i = 0; i < 12; i++) {
    await expect(title(page)).toHaveText(/^(Your turn|You solved it!|Solved together)$/, {
      timeout: 15_000,
    });
    if ((await title(page).textContent()) !== 'Your turn') break;
    ({ state } = await saved(page));
    const secret = state.puzzle.words[1].word;
    const played = state.turns.flatMap((t) => (t.kind === 'hint' ? [t.word] : []));
    const word = await hintToward(page, state.hands[1], secret, played);
    await page.keyboard.type(word);
    await page.keyboard.press('Enter');
    await expect(title(page)).not.toHaveText('Your turn');
  }
  await expect(title(page)).toHaveText('Solved together', WIN);
  await expect(page.getByText('Bot game')).toBeVisible();
  await expect(page.getByText('Your word', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Share/ })).toHaveCount(0);
  await expectNoAxeViolations(page);

  // Another one is on new words, and it's the player who starts it.
  await page.getByRole('button', { name: 'Play again' }).click();
  await opened(page, 'Your turn');
  const next = await saved(page);
  expect(next.n).toBe(2);
  expect(next.state.puzzle.words[0].word).not.toBe(state.puzzle.words[0].word);

  // Word checks went to the server, and for the metrics, when the game started and how it ended.
  expect(asked.filter((path) => /^\/api\/(room|team$|join|opening)|websocket/.test(path))).toEqual(
    [],
  );
  expect(counted).toEqual([
    { started: true, over: null },
    { started: false, over: { won: true, turns: expect.any(Number) as unknown } },
  ]);
});

test('a hint lands once, and is just there on the way back into the game', async ({ page }) => {
  const word = 'dole';
  await startBot(page, [{ seat: 2, kind: 'hint', word, colors: colorWord(word, 'dolphin') }], 2);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  const play = page.getByRole('button', { name: 'Play with Bot' });
  await play.click();
  await opened(page, 'Your turn');
  // The letters it places come out of the hint, up into the word.
  const mine = page.getByRole('region', { name: 'Your word' });
  const thrown = mine.locator('.tile[data-from]');
  const waiting = mine.locator('.tile[data-arrives^="mine-"]');
  await expect(thrown.filter({ hasText: /^[DOL]$/i })).toHaveCount(3);
  await expect(waiting).toHaveCount(0);

  // They're on the start screen too now, and come from there instead.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.word-so-far [data-leaves]')).toHaveCount(3);
  await play.click();
  await opened(page, 'Your turn');
  await expect(waiting).toHaveCount(3);
  await expect(thrown).toHaveCount(0);

  // A reload makes no difference.
  await page.reload();
  await page.getByRole('radio', { name: 'Bot' }).check();
  await play.click();
  await opened(page, 'Your turn');
  await expect(waiting).toHaveCount(3);
  await expect(thrown).toHaveCount(0);
});

test('letters rise out of a hint over the hints around it', async ({ page }) => {
  const hint = (seat: 1 | 2, word: string) => ({
    seat,
    kind: 'hint' as const,
    word,
    colors: colorWord(word, seat === 2 ? 'dolphin' : 'harvest'),
  });
  await startBot(page, [hint(2, 'nor'), hint(1, 'hare'), hint(2, 'dial')], 2);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  // Holds the letter as it passes the hint above its own.
  const held = page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const look = () => {
          const rising = document.querySelector('.word-cells .tile[data-from]')?.getAnimations();
          if (!rising?.length) return requestAnimationFrame(look);
          const { delay = 0, duration } = rising[0]?.effect?.getTiming() ?? {};
          for (const a of rising) {
            a.pause();
            a.currentTime = delay + Number(duration) * 0.3;
          }
          resolve();
        };
        look();
      }),
  );
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await held;
  await opened(page, 'Your turn');
  const seen = () =>
    page.evaluate(() => {
      const tile = document.querySelector('.word-cells .tile[data-from]');
      const box = tile?.getBoundingClientRect();
      if (!tile || !box) return null;
      const above = document.querySelector('[data-row="0"] .tile')?.getBoundingClientRect();
      const x = box.left + box.width / 2;
      return {
        overTheHintAbove: !!above && box.top < above.bottom && box.bottom > above.top,
        // From its top edge to its bottom one, nothing is in front of it.
        inFront: [0.1, 0.5, 0.9].every(
          (part) => document.elementFromPoint(x, box.top + box.height * part) === tile,
        ),
      };
    });
  await expect.poll(seen).toEqual({ overTheHintAbove: true, inFront: true });
});

test('leaving a game with the bot keeps it, and the bot plays on', async ({ page }) => {
  await startBot(page);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  await expect(page.getByRole('heading', { name: 'You go first' })).toBeVisible();
  await expect(page.getByText('6 letters each')).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await opened(page, 'Your turn');
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Bot’s turn');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Your turn' })).toBeVisible();
  expect((await saved(page)).state.turns).toHaveLength(2);

  // The phone has no partners, so the main thing to do after a reload is still to find one.
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Bot' })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Play on two phones' })).toBeVisible();
  await page.getByRole('radio', { name: 'Bot' }).check();
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await opened(page, 'Your turn');

  // A word that isn't one costs nothing.
  await page.keyboard.type('hhh');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(title(page)).toHaveText('Your turn');

  // Giving up needs nobody's say-so.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Reveal the words' }).click();
  await page.getByRole('button', { name: 'Reveal', exact: true }).click();
  await opened(page, 'The words were…');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();
});

test('says so when the bot passes', async ({ page }) => {
  await startBot(page, [
    { kind: 'hint', seat: 1, word: 'hare', colors: colorWord('hare', 'harvest') },
    { kind: 'hint', seat: 2, word: 'hold', colors: colorWord('hold', 'dolphin') },
  ]);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await opened(page, 'Your turn');
  // One hint isn't enough for the bot, and there's no one left to give a hint to.
  await guessOwn(page, 'dolphin');
  await expect(page.getByText('Bot passed. Give another hint.', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(title(page)).toHaveText('Your turn');
  await expectNoAxeViolations(page);
});

test('a move that can’t be checked stays on the rack', async ({ page }) => {
  await startBot(page);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await opened(page, 'Your turn');
  await page.route('**/api/words?*', (route) => route.abort());
  await page.keyboard.type('hare');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Couldn’t reach the word list');
  await page.unroute('**/api/words?*');
  await press(page, 'Play HARE');
  await expect(title(page)).toHaveText('Bot’s turn');
});

/** A hint of real letters of `secret`, three or four at a time. */
async function hintToward(page: Page, hand: string[], secret: string, played: string[]) {
  const own = Array.from(secret);
  for (let from = 0; from < own.length; from++) {
    const some = [...own.slice(from), ...own.slice(0, from)].slice(0, 5);
    const word = await realWord(page, some).catch(() => null);
    if (word && !played.includes(word)) return word;
  }
  const rest = hand.filter((_, i) => i % 2 === played.length % 2);
  return realWord(page, rest);
}
