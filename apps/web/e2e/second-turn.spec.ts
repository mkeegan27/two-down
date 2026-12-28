import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { PlayerView } from '@two-down/game';
import { opened, realWord, settle } from './sample';

/**
 * A new player's guided second turn, on two phones that have never played. It
 * asks if they know their word, then has one thing to do.
 */

/** A phone that has never played, and what the server last told it. */
async function phone(browser: Browser, info: TestInfo) {
  const device = info.project.name === 'iphone' ? devices['iPhone 15'] : devices['Pixel 7'];
  const context = await browser.newContext({
    ...device,
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
    timezoneId: 'UTC',
  });
  const page = await context.newPage();
  let view: PlayerView | null = null;
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      const message = JSON.parse(String(frame.payload)) as { type: string; view?: PlayerView };
      if (message.type === 'view' && message.view) view = message.view;
    });
  });
  const seen = () => {
    if (!view) throw new Error('No game yet');
    return view;
  };
  return { page, seen, close: () => context.close() };
}

type Phone = Awaited<ReturnType<typeof phone>>;

const QUESTION = 'Do you know your word?';

/** A real word they haven't played: it leaves out the first letter of the last one. */
function newHint({ page, seen }: Phone): Promise<string> {
  const { turns, seat, hand } = seen();
  const last = turns.findLast((t) => t.kind === 'hint' && t.seat === seat);
  const used = last?.kind === 'hint' ? last.word[0] : undefined;
  return realWord(
    page,
    hand.filter((letter) => letter !== used),
  );
}

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

/** Sam starts with a hint, and Maya answers it with hers on the invite. It's Sam's move. */
async function firstHints(sam: Phone, maya: Phone) {
  const tiles = sam.page.waitForResponse(/\/api\/opening$/);
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Start a game with a friend' }).click();
  const { view } = (await (await tiles).json()) as { view: PlayerView };
  await opened(sam.page, 'Start with a hint');
  await sam.page.keyboard.type(await realWord(sam.page, view.hand));
  await sam.page.keyboard.press('Enter');
  await opened(sam.page, 'Now send it');
  await sam.page.getByLabel('Your name').fill('Sam');
  const made = sam.page.waitForResponse((r) => r.url().endsWith('/api/team') && r.ok());
  await sam.page.getByRole('button', { name: /^(Send to a friend|Copy the link)$/ }).click();
  const { invite } = (await (await made).json()) as { invite: string };

  const turn = await maya.page.request.get(`/api/join/${invite}/turn`);
  const hand = ((await turn.json()) as { view: PlayerView }).view.hand;
  await maya.page.goto(`/join/${invite}`);
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(maya.page, 'Now give Sam a hint');
  await maya.page.keyboard.type(await realWord(maya.page, hand));
  await maya.page.keyboard.press('Enter');
  await opened(maya.page, 'Send it to Sam');
  await maya.page.getByLabel('Your name').fill('Maya');
  await maya.page.getByRole('button', { name: /^Send/ }).click();
  await expect(maya.page.getByRole('heading', { level: 1, name: 'Sam’s turn' })).toBeVisible();
}

test('asks a new player if they know their word, then has one thing to do', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await sam.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await firstHints(sam, maya);

  // Sam started the game, and this is the first turn with a hint to go on.
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(sam.page, QUESTION);
  await expect(sam.page.getByRole('list', { name: 'Hints from Maya' })).toBeVisible();
  await expect(sam.page.locator('[data-key]')).toHaveCount(0);
  await expectNoAxeViolations(sam.page);

  // Either answer can be taken back, and what's been spelled stays.
  await sam.page.getByRole('button', { name: 'Guess my word' }).click();
  await opened(sam.page, 'What’s your word?');
  await expectNoAxeViolations(sam.page);
  await sam.page.getByRole('button', { name: 'Back' }).click();
  await opened(sam.page, QUESTION);
  await sam.page.getByRole('button', { name: 'Give Maya another hint' }).click();
  await opened(sam.page, 'Give Maya another hint');
  await expectNoAxeViolations(sam.page);
  const hint = await newHint(sam);
  await sam.page.keyboard.type(hint);
  await sam.page.getByRole('button', { name: 'Back' }).click();
  await opened(sam.page, QUESTION);

  // Coming back to the game goes straight to what was being spelled.
  await sam.page.reload();
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(sam.page, 'Give Maya another hint');
  await sam.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  // From here it's both words at once.
  await opened(sam.page, 'Maya’s turn');
  await expect(sam.page.getByRole('list', { name: 'Hints you gave Maya' })).toBeVisible();

  // It opens for Maya too, who's watching. Sam has chosen once now, and isn't asked again.
  await opened(maya.page, QUESTION);
  await maya.page.getByRole('button', { name: 'Give Sam another hint' }).click();
  await opened(maya.page, 'Give Sam another hint');
  await maya.page.keyboard.type(await newHint(maya));
  await maya.page.keyboard.press('Enter');
  await opened(maya.page, 'Sam’s turn');
  await expect(sam.page.getByRole('heading', { level: 1 })).toHaveText('Your turn');
  await expect(sam.page.getByRole('region')).toHaveCount(2);

  await sam.close();
  await maya.close();
});

test('goes from waiting straight to the question when a friend answers', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await sam.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
    const headings: string[] = [];
    Object.assign(window, { headings });
    new MutationObserver(() => {
      const now = document.querySelector('h1')?.textContent;
      if (now && now !== headings.at(-1)) headings.push(now);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  // Maya's connection is slow, so anything her phone does after joining takes a while.
  await maya.page.routeWebSocket(/\/api\/room/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      setTimeout(() => {
        server.send(message);
      }, 1500);
    });
  });
  await firstHints(sam, maya);

  await opened(sam.page, QUESTION);
  const headings = await sam.page.evaluate(
    () => (window as unknown as { headings: string[] }).headings,
  );
  expect(headings.slice(headings.indexOf('Your hint is on its way'))).toEqual([
    'Your hint is on its way',
    QUESTION,
  ]);

  // Maya's letters are on the board, not still on her rack.
  await expect(maya.page.getByRole('list', { name: 'Hints you gave Sam' })).toBeVisible();
  await expect(maya.page.getByRole('button', { name: /^Play / })).toHaveCount(0);

  await sam.close();
  await maya.close();
});

test('never interrupts a new player who’s already spelling when their turn comes', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await sam.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await firstHints(sam, maya);

  await maya.page.keyboard.type(maya.seen().hand[0] ?? '');
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await sam.page.getByRole('button', { name: 'Guess my word' }).click();
  await opened(sam.page, 'What’s your word?');
  // A right guess shows in place, with both words up.
  const word = maya.seen().words[sam.seen().seat] ?? '';
  await sam.page.keyboard.type(word);
  await sam.page.keyboard.press('Enter');
  await opened(sam.page, 'Maya’s turn');
  await expect(maya.page.getByRole('heading', { level: 1 })).toHaveText('Your turn');

  await sam.close();
  await maya.close();
});

test('never asks someone who has played before, on a phone that has forgotten it', async ({
  browser,
}, info) => {
  const sam = await phone(browser, info);
  const maya = await phone(browser, info);
  await sam.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await firstHints(sam, maya);

  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await sam.page.getByRole('button', { name: 'Give Maya another hint' }).click();
  await opened(sam.page, 'Give Maya another hint');
  await sam.page.keyboard.type(await newHint(sam));
  await sam.page.keyboard.press('Enter');
  await opened(sam.page, 'Maya’s turn');
  await opened(maya.page, QUESTION);
  await maya.page.getByRole('button', { name: 'Give Sam another hint' }).click();
  await opened(maya.page, 'Give Sam another hint');
  await maya.page.keyboard.type(await newHint(maya));
  await maya.page.keyboard.press('Enter');
  await expect(sam.page.getByRole('heading', { level: 1 })).toHaveText('Your turn');

  await sam.page.goto('/');
  await sam.page.evaluate(() => {
    localStorage.clear();
  });
  await sam.page.reload();
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(sam.page, 'Your turn');
  await expect(sam.page.getByRole('region')).toHaveCount(2);

  await sam.close();
  await maya.close();
});
