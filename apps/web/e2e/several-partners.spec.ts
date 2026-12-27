import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { PlayerView, ServerMessage, TeamInfo } from '@two-down/game';
import { knowsTurns, opened, playedBefore, realWord, WIN } from './sample';

/**
 * Playing with more than one person in a day, on real phones and a real
 * Worker: nobody ever meets words they've seen, and nobody has to know why.
 * Every order people can join in is covered in
 * apps/server/src/partners.test.ts; these follow the main ones on screen.
 */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Phone {
  name: string;
  page: Page;
  /** The game as this phone last saw it. */
  view: () => PlayerView | undefined;
  /** Every secret word this phone has been shown, its own once solved. */
  words: Set<string>;
}

/** A phone of someone who has played before, so no turn is guided. */
async function phone(browser: Browser, info: TestInfo, name: string): Promise<Phone> {
  const device = info.project.name === 'iphone' ? devices['iPhone 15'] : devices['Pixel 7'];
  const context = await browser.newContext({
    ...device,
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
    timezoneId: 'UTC',
  });
  const page = await context.newPage();
  await knowsTurns(page);
  await playedBefore(page);
  let last: PlayerView | undefined;
  const words = new Set<string>();
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      const message = JSON.parse(String(frame.payload)) as ServerMessage;
      if (message.type !== 'view') return;
      last = message.view;
      for (const word of Object.values(last.words)) if (word) words.add(word);
    });
  });
  return { name, page, view: () => last, words };
}

const phones = (browser: Browser, info: TestInfo, ...names: string[]) =>
  Promise.all(names.map((name) => phone(browser, info, name)));

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const card = (page: Page) => page.locator('.today-card');
const partners = (page: Page) => page.getByRole('group', { name: 'Playing with' });

async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/** `from` starts a team with a link, and `to` joins it, before either opens the game. */
async function pair(from: Phone, to: Phone) {
  const started = await from.page.request.post('/api/team', {
    data: { name: from.name, timeZone: 'UTC' },
  });
  const { invite } = (await started.json()) as TeamInfo;
  await to.page.request.post('/api/join', { data: { code: invite, name: to.name } });
}

/** Spells a hint on the start screen and sends it. Returns the link's path. */
async function inviteFromStart(p: Phone, button: string): Promise<string> {
  const tiles = p.page.waitForResponse(/\/api\/opening$/);
  await p.page.getByRole('button', { name: button, exact: true }).click();
  const { view } = (await (await tiles).json()) as { view: PlayerView };
  await opened(p.page, 'Start with a hint');
  await p.page.keyboard.type(await realWord(p.page, [...view.hand]));
  await p.page.keyboard.press('Enter');
  await opened(p.page, 'Now send it');
  const name = p.page.getByLabel('Your name');
  if ((await name.count()) > 0) await name.fill(p.name);
  await p.page.getByRole('button', { name: 'Copy just the link' }).click();
  await expect(heading(p.page)).toHaveText(/Copied|ready to send/);
  const all = (await (await p.page.request.get('/api/teams')).json()) as TeamInfo[];
  return `/hint/${all.find((t) => t.invite)?.invite ?? ''}`;
}

/** Which words this phone's invite will be on. Once asked, it keeps them until one is sent. */
async function inviteWords(p: Phone): Promise<string> {
  const res = await p.page.request.get('/api/opening');
  return ((await res.json()) as { puzzle: string }).puzzle;
}

/** Whoever's turn it is guesses their word, then the other does. */
async function solve(a: Phone, b: Phone) {
  await expect(heading(a.page)).toHaveText(/turn$/);
  await expect(heading(b.page)).toHaveText(/turn$/);
  const [first, second] = (await heading(a.page).textContent()) === 'Your turn' ? [a, b] : [b, a];
  const wordOf = (p: Phone, other: Phone) => other.view()?.words[p.view()?.seat ?? 1] ?? '';
  for (const [p, other] of [
    [first, second],
    [second, first],
  ] as const) {
    const word = wordOf(p, other);
    await expect(heading(p.page)).toHaveText('Your turn');
    // A solved word leaves only the guess to make, so the button may be gone.
    await p.page.getByRole('button', { name: /^Guess your word/ }).focus();
    await p.page.keyboard.type(word);
    await p.page.keyboard.press('Enter');
  }
  for (const { page } of [a, b]) {
    await expect(heading(page)).toHaveText('Solved together', WIN);
  }
}

test('plays with a second person the same day, on words neither has seen', async ({
  browser,
}, info) => {
  const [sam, maya, alex] = (await phones(browser, info, 'Sam', 'Maya', 'Alex')) as [
    Phone,
    Phone,
    Phone,
  ];
  // Sam and Maya play the day's puzzle.
  await pair(sam, maya);
  for (const p of [sam, maya]) {
    await p.page.goto('/');
    await expect(card(p.page)).toContainText(/(Test puzzle|No\.) \d+, [78] letters each/);
  }
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await solve(sam, maya);
  await expect(maya.page.getByRole('region', { name: /first tomorrow$/ })).toBeVisible();
  const before = new Set(maya.words);

  // Then Maya asks Alex, who's new here.
  await maya.page.getByRole('button', { name: 'Done' }).click();
  const link = await inviteFromStart(maya, 'New');
  await alex.page.goto(link);
  await opened(alex.page, 'Maya left you a hint');
  await alex.page.getByLabel('Your name').fill('Alex');
  await alex.page.getByRole('button', { name: 'Play with Maya' }).click();
  await solve(maya, alex);
  for (const word of alex.words) expect([...before]).not.toContain(word);

  // Maya has had the day's puzzle, so it isn't offered. Tomorrow is.
  for (const { page } of [maya, alex]) {
    await expect(page.getByRole('region', { name: 'The daily is open' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: /first tomorrow$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  }
  await expectNoAxeViolations(maya.page);
  await Promise.all([sam, maya, alex].map((p) => p.page.context().close()));
});

test('has a game ready with every partner, and marks who’s waiting', async ({ browser }, info) => {
  const [sam, maya, alex] = (await phones(browser, info, 'Sam', 'Maya', 'Alex')) as [
    Phone,
    Phone,
    Phone,
  ];
  // Maya sends both links, so Sam and Alex go first.
  await pair(maya, sam);
  await pair(maya, alex);
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(sam.page, 'Your turn');

  // Sam has seen today's words, so Alex and Maya have others, and the same button.
  await alex.page.goto('/');
  await alex.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(alex.page, 'Your turn');
  await alex.page.keyboard.type(await realWord(alex.page, [...(alex.view()?.hand ?? [])]));
  await alex.page.keyboard.press('Enter');
  await expect(heading(alex.page)).toHaveText('Maya’s turn');

  // Maya's phone opens on Sam. Alex, who has left a hint, has a dot.
  await maya.page.goto('/');
  await expect(partners(maya.page).getByRole('radio', { name: 'Sam' })).toBeChecked();
  const alexChip = partners(maya.page).getByRole('radio', { name: /^Alex ?, your turn$/ });
  await expect(alexChip).not.toBeChecked();
  await expect(partners(maya.page).locator('.who-turn')).toHaveCount(1);
  await expectNoAxeViolations(maya.page);
  await alexChip.check();
  await expect(partners(maya.page).locator('.who-turn')).toHaveCount(0);
  await maya.page.getByRole('button', { name: 'Play with Alex' }).click();
  await opened(maya.page, 'Your turn');
  await solve(alex, maya);

  // Sam's game is still there, untouched, on its own words.
  const alexs = new Set(alex.words);
  await maya.page.getByRole('button', { name: 'Done' }).click();
  await partners(maya.page).getByRole('radio', { name: 'Sam' }).check();
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await expect(heading(maya.page)).toHaveText('Sam’s turn');
  expect(maya.view()?.turns).toEqual([]);
  await solve(sam, maya);
  for (const word of sam.words) expect([...alexs]).not.toContain(word);
  await Promise.all([sam, maya, alex].map((p) => p.page.context().close()));
});

test('calls a partner’s game an extra one, not the daily, once you’ve had that with someone else', async ({
  browser,
}, info) => {
  const [sam, maya, alex] = (await phones(browser, info, 'Sam', 'Maya', 'Alex')) as [
    Phone,
    Phone,
    Phone,
  ];
  await pair(sam, maya);
  await pair(sam, alex);
  // Until anyone has started it, either of them could have the daily with Sam.
  await alex.page.goto('/');
  await expect(card(alex.page)).toContainText(/Daily, (Test puzzle|No\.) \d+, [78] letters each/);
  await sam.page.goto('/');
  await partners(sam.page).getByRole('radio', { name: 'Maya' }).check();
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await maya.page.goto('/');
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await solve(sam, maya);
  await expect(sam.page.getByText('Daily', { exact: true })).toBeVisible();
  await sam.page.getByRole('button', { name: 'Done' }).click();

  // Now it's an extra game with Alex, on both their phones, before it's started and all through it.
  await partners(sam.page).getByRole('radio', { name: 'Alex' }).check();
  await alex.page.reload();
  for (const { page } of [sam, alex]) {
    await expect(card(page)).toContainText('Extra game, 6 letters each');
    await expect(card(page)).not.toContainText('Daily');
  }
  await sam.page.getByRole('button', { name: 'Play with Alex' }).click();
  await alex.page.getByRole('button', { name: 'Play with Sam' }).click();
  for (const { page } of [sam, alex]) {
    await expect(heading(page)).toHaveText(/turn$/);
    await expect(page.getByText('Extra game', { exact: true })).toBeVisible();
  }
  await solve(sam, alex);
  for (const { page } of [sam, alex]) {
    await expect(page.getByText('Extra game', { exact: true })).toBeVisible();
    await expect(page.getByText('Daily', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(card(page)).toContainText('Extra game, 6 letters each');
    await expect(page.getByRole('button', { name: 'See the extra game' })).toBeVisible();
  }

  // And in the list of games they've finished.
  await alex.page.getByRole('button', { name: 'Your games' }).click();
  await alex.page.getByRole('button', { name: /^Today, extra game\./ }).click();
  await expect(alex.page.getByText('Today · Extra game')).toBeVisible();
  // The one with Maya is still the daily.
  await partners(sam.page).getByRole('radio', { name: 'Maya' }).check();
  await expect(sam.page.getByRole('button', { name: 'See the daily' })).toBeVisible();
  await Promise.all([sam, maya, alex].map((p) => p.page.context().close()));
});

test('marks who’s waiting once a second partner is added, without a reload', async ({
  browser,
}, info) => {
  const [sam, maya, alex] = (await phones(browser, info, 'Sam', 'Maya', 'Alex')) as [
    Phone,
    Phone,
    Phone,
  ];
  // Maya sends the link, so Sam goes first, and leaves a hint.
  await pair(maya, sam);
  await sam.page.goto('/');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(sam.page, 'Your turn');
  await sam.page.keyboard.type(await realWord(sam.page, [...(sam.view()?.hand ?? [])]));
  await sam.page.keyboard.press('Enter');
  await expect(heading(sam.page)).toHaveText('Maya’s turn');

  // Maya opens the app with Sam as the only partner, then invites Alex, who answers the hint.
  await maya.page.goto('/');
  const link = await inviteFromStart(maya, 'New');
  await alex.page.goto(link);
  await opened(alex.page, 'Maya left you a hint');
  await alex.page.getByLabel('Your name').fill('Alex');
  await alex.page.getByRole('button', { name: 'Play with Maya' }).click();
  await opened(alex.page, 'Your turn');
  await alex.page.keyboard.type(await realWord(alex.page, [...(alex.view()?.hand ?? [])]));
  await alex.page.keyboard.press('Enter');
  await expect(heading(alex.page)).toHaveText('Maya’s turn');

  // Maya goes back to the start screen. Each partner is marked while the other is picked.
  await expect(heading(maya.page)).toHaveText('Your turn');
  await maya.page.getByRole('button', { name: 'Back' }).click();
  for (const [picked, marked] of [
    ['Sam', 'Alex'],
    ['Alex', 'Sam'],
  ] as const) {
    await partners(maya.page)
      .getByRole('radio', { name: new RegExp(`^${picked}`) })
      .check();
    await expect(
      partners(maya.page).getByRole('radio', { name: new RegExp(`^${marked} ?, your turn$`) }),
    ).toBeVisible();
    await expect(partners(maya.page).locator('.who-turn')).toHaveCount(1);
  }
  await Promise.all([sam, maya, alex].map((p) => p.page.context().close()));
});

test('makes one partner of two people who invite each other', async ({ browser }, info) => {
  const [sam, maya] = (await phones(browser, info, 'Sam', 'Maya')) as [Phone, Phone];
  // Both send before either has met the other, so now and then they're given the
  // same words. A link to words you've had shows no hint (see partners.test.ts),
  // so here Maya gets a fresh browser until theirs differ.
  const sams = await inviteWords(sam);
  while ((await inviteWords(maya)) === sams) await maya.page.context().clearCookies();
  await Promise.all([sam.page.goto('/'), maya.page.goto('/')]);
  const start = 'Start a game with a friend';
  const button = async (p: Phone) =>
    (await p.page.getByRole('button', { name: start }).count()) > 0 ? start : 'Play on two phones';
  await expect(sam.page.locator('.button--big')).toBeVisible();
  await expect(maya.page.locator('.button--big')).toBeVisible();
  const fromSam = await inviteFromStart(sam, await button(sam));
  const fromMaya = await inviteFromStart(maya, await button(maya));

  // Each opens the other's.
  await maya.page.goto(fromSam);
  await opened(maya.page, 'Sam left you a hint');
  const name = maya.page.getByLabel('Your name');
  await expect(name).toHaveCount(0);
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(maya.page, 'Your turn');
  await sam.page.goto(fromMaya);
  await opened(sam.page, 'Maya left you a hint');
  await sam.page.getByRole('button', { name: 'Play with Maya' }).click();
  await expect(heading(sam.page)).toHaveText(/turn$/);

  // Each has the other once, and they're on the same team.
  const ids: string[] = [];
  for (const { page } of [sam, maya]) {
    const teams = (await (await page.request.get('/api/teams')).json()) as TeamInfo[];
    expect(teams).toHaveLength(1);
    ids.push(teams[0]?.id ?? '');
  }
  expect(ids[0]).toBe(ids[1]);
  await Promise.all([sam, maya].map((p) => p.page.context().close()));
});

test('opens a partner’s new link as a game with them, not a second team', async ({
  browser,
}, info) => {
  const [sam, maya] = (await phones(browser, info, 'Sam', 'Maya')) as [Phone, Phone];
  await pair(sam, maya);
  await sam.page.goto('/');
  const link = await inviteFromStart(sam, 'New');
  await maya.page.goto(link);
  await opened(maya.page, 'Sam left you a hint');
  // Maya's name is known, so there's only a button.
  await expect(maya.page.getByLabel('Your name')).toHaveCount(0);
  await maya.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(maya.page, 'Your turn');
  await expect(heading(sam.page)).toHaveText('Maya’s turn');
  await solve(sam, maya);
  await expect(maya.page.getByRole('region', { name: 'The daily is open' })).toBeVisible();
  for (const { page } of [sam, maya]) {
    await page.goto('/');
    await expect(page.locator('.button--big')).toHaveText(/^Play with/);
    expect(await (await page.request.get('/api/teams')).json()).toHaveLength(1);
  }
  await Promise.all([sam, maya].map((p) => p.page.context().close()));
});
