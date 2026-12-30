import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import {
  devices,
  expect,
  test,
  type Browser,
  type Page,
  type TestInfo,
  type WebSocketRoute,
} from '@playwright/test';
import {
  addDays,
  firstSeatOn,
  puzzleFor,
  puzzleLabel,
  type PuzzleList,
  type PuzzleWord,
} from '@two-down/game';
import { dissolves, knowsTurns, opened, playedBefore, shortHint, WIN } from './sample';

/**
 * Two phones, two browser contexts with their own cookies, one real Worker
 * with its Durable Objects (wrangler dev). The server picks the puzzle, so
 * these tests look up today's in the sample puzzles, as the server does.
 */

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const data = (file: string) =>
  readFileSync(new URL(`../../../data/${file}`, import.meta.url), 'utf8');
const samples = JSON.parse(data('puzzles.json')) as PuzzleList;
const dictionary = data('dictionary.txt').split('\n');

// The teams below start in UTC, so the server's "today" is the UTC date.
const today = new Date().toISOString().slice(0, 10);
const puzzle = puzzleFor(samples, today);
// Sam starts the team (seat 1) and solves the first word; Maya solves the second. From a link
// without a hint, Maya goes first in its first game, having just joined.
const samWord = puzzle?.words[0].word ?? '';
const mayaWord = puzzle?.words[1].word ?? '';

/**
 * A real word, 4 to 5 letters, spelled from a hand, that doesn't give the secret away.
 * It places 2 letters at most: more would slam down instead of coming tile by tile.
 */
function hintFrom(word: PuzzleWord): string {
  const hand = Array.from(word.word + word.decoys);
  const found = dictionary.find((w) => {
    if (w.length < 4 || w.length > 5 || w.includes(word.word)) return false;
    if (Array.from(w).filter((letter, i) => letter === word.word[i]).length > 2) return false;
    const left = [...hand];
    for (const letter of w) {
      const i = left.indexOf(letter);
      if (i < 0) return false;
      left.splice(i, 1);
    }
    return true;
  });
  if (!found) throw new Error(`No hint in ${word.word}`);
  return found;
}

/** The same from tiles the server dealt. Too short to hold a word of six letters or more. */
const hintIn = (view: { hand: string[] }) => hintFrom({ word: view.hand.join(''), decoys: '' });

/** Starts a game with a friend, and returns a hint that can be spelled for it. */
async function startWithHint(page: Page): Promise<string> {
  const tiles = page.waitForResponse(/\/api\/opening$/);
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  const { view } = (await (await tiles).json()) as { view: { hand: string[] } };
  await opened(page, 'Start with a hint');
  return hintIn(view);
}

/** From their first look at the invite's tiles, a hint a friend can answer `invite` with. */
async function answerTo(page: Page, invite: string): Promise<string> {
  const turn = await page.request.get(`/api/join/${invite}/turn`);
  return hintIn(((await turn.json()) as { view: { hand: string[] } }).view);
}

/** The value of the stat labeled `label` (a dt), wherever it's shown. */
const stat = (page: Page, label: string) =>
  page
    .locator('.stat')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) })
    .locator('dd');

/** A phone: a context of its own (its own cookie jar), sized like the project's device. */
async function phone(browser: Browser, info: TestInfo) {
  const device = info.project.name === 'iphone' ? devices['iPhone 15'] : devices['Pixel 7'];
  const context = await browser.newContext({
    ...device,
    baseURL: info.project.use.baseURL ?? 'http://localhost:4173',
    timezoneId: 'UTC',
  });
  const page = await context.newPage();
  await knowsTurns(page);
  /** Every message the server sent this phone, as received. */
  const received: string[] = [];
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      received.push(String(frame.payload));
    });
  });
  return { page, received, close: () => context.close() };
}

async function expectNoAxeViolations(page: Page) {
  // Let screens and tiles finish moving; mid-motion they're see-through or overlapping.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

/**
 * Keeps every screen heading from now on, or whatever else `selector` picks, in order. Call what it
 * returns to read them.
 */
async function headings(page: Page, selector = 'h1') {
  // Each watcher keeps its own list, under its selector.
  await page.evaluate((selector) => {
    const said: string[] = [];
    const listen = () => {
      const text = document.querySelector(selector)?.textContent;
      if (text && text !== said.at(-1)) said.push(text);
    };
    listen();
    new MutationObserver(listen).observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    (window as unknown as Record<string, string[]>)[selector] = said;
  }, selector);
  return () =>
    page.evaluate(
      (selector) => (window as unknown as Record<string, string[]>)[selector],
      selector,
    );
}

/**
 * From the next page load, a browser whose clipboard lands in `window.copied`,
 * with no share sheet unless `shareSheet` is set.
 */
async function copyInsteadOfShare(page: Page, { shareSheet = false } = {}) {
  await page.addInitScript((shareSheet) => {
    const share = shareSheet ? () => Promise.resolve() : undefined;
    Object.defineProperty(navigator, 'share', { value: share });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => {
          (window as unknown as { copied: string }).copied = text;
          return Promise.resolve();
        },
      },
    });
  }, shareSheet);
}

/**
 * Sam starts a team and Maya joins it from the link. Returns the link. Maya
 * has played before, so her first turn isn't guided.
 */
async function pair(sam: Page, maya: Page): Promise<string> {
  await playedBefore(maya);
  await sam.goto('/');
  await sam.getByRole('button', { name: 'Start a game with a friend' }).click();
  await sam.getByRole('button', { name: 'Just send a link' }).click();
  await expect(
    sam.getByRole('heading', { level: 1, name: 'Start a game with a friend' }),
  ).toBeFocused();
  await sam.getByLabel('Your name').fill('Sam');
  await sam.getByRole('button', { name: 'Start a team' }).click();
  await expect(sam.getByRole('heading', { level: 1, name: 'Invite your partner' })).toBeFocused();
  await expect(sam.getByText('The link works once, for a day.')).toBeVisible();
  await expectNoAxeViolations(sam);
  const link = (await sam.locator('.invite-link-url').textContent()) ?? '';
  expect(link).toMatch(/\/join\/[\w-]+\.[\w-]+$/);

  await maya.goto(new URL(link).pathname);
  await expect(maya.getByRole('heading', { level: 1, name: 'Sam invited you' })).toBeFocused();
  await expectNoAxeViolations(maya);
  await maya.getByLabel('Your name').fill('Maya');
  await maya.getByRole('button', { name: 'Join Sam' }).click();
  // The join link leaves the address bar once it's used.
  await expect(maya).toHaveURL(/\/$/);
  return link;
}

test.skip(!puzzle, `No puzzle scheduled for ${today}`);

test('shows a partner’s move landing tile by tile, without holding anyone up', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  const [first, second] = [m.page, s.page];
  const [forFirst, forSecond] = [1, 0];
  const hintFor = (n: number) => hintFrom(puzzle?.words[n] ?? { word: '', decoys: '' });
  await expect(first.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(second.getByRole('heading', { level: 1, name: /’s turn$/ })).toBeVisible();

  // The second player has another app open. The move waits, still in the air, until they look.
  const look = (hidden: boolean) =>
    second.evaluate((hidden) => {
      const now = { hidden, visibilityState: hidden ? 'hidden' : 'visible' };
      for (const [key, value] of Object.entries(now))
        Object.defineProperty(document, key, { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await look(true);
  await expect(first.getByRole('button', { name: /^Play hint/ })).toBeVisible();
  const hint = hintFor(forSecond);
  await first.keyboard.type(hint);
  await first.keyboard.press('Enter');
  const flying = second.locator('.tile-flying');
  await expect(flying).toHaveCount(hint.length);
  await second.waitForTimeout(1500);
  await expect(flying).toHaveCount(hint.length);
  await look(false);

  // It's their turn already, so they can spell a hint while the tiles land.
  const answer = hintFor(forFirst);
  await second.keyboard.type(answer);
  await expect(second.getByRole('button', { name: `Play ${answer.toUpperCase()}` })).toBeEnabled();
  await expect(flying).toHaveCount(0);
  await expect(second.locator('[data-row="0"] .tile').first()).toHaveCSS('opacity', '1');

  // With Reduce Motion on, a move is just there.
  await first.emulateMedia({ reducedMotion: 'reduce' });
  await first.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.tile-flying')) document.title = 'moved';
    }).observe(document.body, { childList: true });
  });
  await second.keyboard.press('Enter');
  await expect(first.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(first.locator('.word-panel--big [data-row] .tile')).toHaveCount(answer.length);
  expect(await first.title()).not.toBe('moved');

  await s.close();
  await m.close();
});

test('shows how many letters a partner has down as they type, never which', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  const [first, second] = [m, s];
  const hint = hintFrom(puzzle?.words[0] ?? { word: '', decoys: '' });
  await expect(first.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(second.page.getByRole('heading', { level: 1, name: /’s turn$/ })).toBeVisible();
  const blocks = second.page.locator('.word-row--coming .tile');

  // A hint shows as blank blocks under your own word, one a letter, and backspace takes one away.
  await first.page.keyboard.type(hint.slice(0, 2));
  await expect(blocks).toHaveCount(2);
  await expect(blocks).toHaveText(['', '']);
  await expectNoAxeViolations(second.page);
  await first.page.keyboard.press('Backspace');
  await expect(blocks).toHaveCount(1);
  const told = second.received.filter((message) => message.includes('"spelling"'));
  expect(told.length).toBeGreaterThan(0);
  for (const message of told) {
    expect(Object.keys(JSON.parse(message) as object).sort()).toEqual([
      'count',
      'kind',
      'turn',
      'type',
    ]);
  }

  // With the menu open, the blocks fly under it.
  await second.page.getByRole('button', { name: 'Menu' }).click();
  const onTop = second.page.evaluate(async () => {
    const panel = document.querySelector('.game-menu-panel');
    if (!panel) throw new Error('The menu is closed');
    const seen = new Set<string>();
    const until = performance.now() + 10_000;
    let flew = false;
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame);
      const block = document.querySelector<HTMLElement>('.tile-flying');
      if (!block && flew) break;
      if (!block) continue;
      flew = true;
      // Taps go through a block in the air, and so would asking what's on top.
      block.style.pointerEvents = 'auto';
      const b = block.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      if (x < p.left || x > p.right || y < p.top || y > p.bottom) continue;
      seen.add(document.elementFromPoint(x, y)?.closest('.tile-flying') ? 'block' : 'menu');
    }
    return [...seen];
  });
  await first.page.keyboard.type(hint.charAt(1));
  await expect(blocks).toHaveCount(2);
  expect(await onTop).toEqual(['menu']);
  await first.page.keyboard.press('Backspace');
  await expect(blocks).toHaveCount(1);
  await second.page.keyboard.press('Escape');

  // Someone who opens the game partway through sees what's down already.
  await second.page.reload();
  await second.page.getByRole('button', { name: /^Play with / }).click();
  await expect(blocks).toHaveCount(1);

  // A guess shows under the partner's word instead, since that's the word it's for.
  await first.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await expect(blocks).toHaveCount(0);
  await first.page.keyboard.type('abc');
  await expect(second.page.locator('.word-panel--small .word-row--coming .tile')).toHaveCount(3);

  // Played, the letters take the blocks' place.
  await first.page
    .getByRole('button', { name: /^Hint for/ })
    .first()
    .focus();
  await first.page.keyboard.type(hint.slice(1));
  await expect(second.page.locator('.word-panel--big .word-row--coming .tile')).toHaveCount(
    hint.length,
  );
  await first.page.keyboard.press('Enter');
  await expect(second.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(blocks).toHaveCount(0);
  await expect(second.page.locator('.word-panel--big [data-row="0"] .tile')).toHaveText(
    Array.from(hint.toUpperCase()),
  );
  await expect(second.page.locator('.tile-flying')).toHaveCount(0);

  await s.close();
  await m.close();
});

test('knocks on both phones, or only your own when your partner is away', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  const [first, second] = [m, s];
  await expect(first.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  const tiles = second.page.locator('.word-panel--small .word-cells').first();
  const title = '.word-panel--big .word-panel-title';
  /** Long enough for the next knock to count. */
  const gap = () => second.page.waitForTimeout(1300);
  await expect(second.page.getByRole('button', { name: 'Maya is playing…' })).toBeDisabled();
  const knocks = (to: typeof s) => to.received.filter((message) => message.includes('"knock"'));
  // How far any tile, and any key, is moved up at the most.
  const watch = (page: Page) =>
    page.evaluate(() => {
      const most = { tiles: 0, keys: 0 };
      (window as unknown as { most: typeof most }).most = most;
      const up = (all: string) =>
        Math.max(
          0,
          ...Array.from(document.querySelectorAll(all), (el) => {
            const [, y = '0'] = getComputedStyle(el).translate.split(' ');
            return -parseFloat(y);
          }),
        );
      const look = () => {
        most.tiles = Math.max(most.tiles, up('.word-panel .tile'));
        most.keys = Math.max(most.keys, up('.key'));
        requestAnimationFrame(look);
      };
      look();
    });
  const moved = (page: Page) =>
    page.evaluate(() => (window as unknown as { most: { tiles: number; keys: number } }).most);

  // A tap on the tiles knocks. Their tiles jump a little, their keys don't, and it's said aloud.
  await watch(first.page);
  await tiles.click();
  await expect.poll(() => knocks(first).length).toBe(1);
  await expect(first.page.getByText('Sam knocked.')).toBeAttached();
  await expect.poll(async () => (await moved(first.page)).tiles).toBeGreaterThan(1);
  expect((await moved(first.page)).tiles).toBeLessThanOrEqual(5);
  expect((await moved(first.page)).keys).toBe(0);

  // Here, every tap moves the tiles, as it lands. The partner still hears one, so it can't nag.
  await second.page.evaluate(() => {
    const count = { jumps: 0 };
    (window as unknown as { count: typeof count }).count = count;
    const tile = document.querySelector('.word-panel--small .word-cells .tile');
    if (!tile) throw new Error('No tiles to knock on');
    tile.animate = (...how) => {
      count.jumps++;
      return Element.prototype.animate.apply(tile, how);
    };
  });
  const jumps = () =>
    second.page.evaluate(() => (window as unknown as { count: { jumps: number } }).count.jumps);
  await tiles.hover();
  for (let tap = 1; tap <= 5; tap++) {
    await second.page.mouse.down();
    expect(await jumps()).toBe(tap);
    await second.page.mouse.up();
  }
  await second.page.waitForTimeout(300);
  expect(knocks(first)).toHaveLength(1);

  // A tap on the open table knocks too, right there, whoever's turn it is.
  await first.page.locator(title).click();
  await expect.poll(() => knocks(second).length).toBe(1);
  const { x, y } = JSON.parse(knocks(second)[0] ?? '{}') as { x: number; y: number };
  expect(x).toBeLessThan(60);
  expect(y).toBeLessThan(40);

  // Tapping beside an open menu, or missing a key, isn't a knock.
  await gap();
  await first.page.getByRole('button', { name: 'Menu' }).click();
  await first.page.locator(title).click({ position: { x: 2, y: 5 } });
  await first.page.keyboard.press('Escape');
  await first.page.locator('.controls').click({ position: { x: 2, y: 2 } });
  // Nor is tapping a row to type in it. Tapping the one already in use is.
  const guess = first.page.getByRole('button', { name: /^Guess your word/ });
  await guess.click();
  await first.page.waitForTimeout(300);
  expect(knocks(second)).toHaveLength(1);
  await guess.click();
  await expect.poll(() => knocks(second).length).toBe(2);
  await first.page
    .getByRole('button', { name: /^Hint for/ })
    .first()
    .click();
  // It never gets in the way of the letters.
  const hint = hintFrom(puzzle?.words[0] ?? { word: '', decoys: '' });
  await first.page.keyboard.type(hint);
  await tiles.click();
  await expect(
    first.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }),
  ).toBeEnabled();
  expect(knocks(second)).toHaveLength(2);

  // With Reduce Motion on, nothing moves, and it's still said.
  await first.page.emulateMedia({ reducedMotion: 'reduce' });
  await gap();
  await watch(first.page);
  const heard = knocks(first).length;
  await tiles.click();
  await expect.poll(() => knocks(first).length).toBe(heard + 1);
  await first.page.waitForTimeout(400);
  expect((await moved(first.page)).tiles).toBe(0);

  // Once they look away, nothing is sent, and the tiles here still move.
  await setVisible(first.page, false);
  await gap();
  await watch(second.page);
  await second.page.locator(title).click();
  await expect.poll(async () => (await moved(second.page)).tiles).toBeGreaterThan(0.5);
  expect(knocks(first)).toHaveLength(heard + 1);

  await s.close();
  await m.close();
});

test('never shows a partner their own word when it’s tried as a guess', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(m.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(s.page.getByRole('heading', { level: 1, name: /’s turn$/ })).toBeVisible();

  await m.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await m.page.keyboard.type(samWord);
  await m.page.keyboard.press('Enter');
  await expect(m.page.getByRole('alert')).toHaveText('That’s Sam’s word. Yours is still hidden.');
  await expect(m.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();

  // Taking a letter back reaches Sam's phone after anything the guess could have sent.
  await m.page.keyboard.press('Backspace');
  await expect(s.page.locator('.word-row--coming .tile')).toHaveCount(samWord.length - 1);
  await expect(s.page.getByRole('heading', { level: 1, name: /’s turn$/ })).toBeVisible();
  expect(s.received.join('').toLowerCase()).not.toContain(samWord);

  await s.close();
  await m.close();
});

test('pairs two phones by link and plays a game live, never sending a phone its own word', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);

  const [first, second] = [m, s];
  const [firstName, secondName] = ['Maya', 'Sam'];
  const [firstWord, secondWord] = [mayaWord, samWord];

  // Both phones open the game: one to move, one to wait.
  await expect(first.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(
    second.page.getByRole('heading', { level: 1, name: `${firstName}’s turn` }),
  ).toBeVisible();
  await expect(
    second.page.getByRole('button', { name: `${firstName} is playing…` }),
  ).toBeDisabled();
  await expectNoAxeViolations(first.page);
  await expectNoAxeViolations(second.page);

  // Turn 1: a hint for the second player's word, from the first player's tiles.
  const hint = hintFrom(puzzle?.words[0] ?? { word: '', decoys: '' });
  await first.page.keyboard.type(hint);
  await first.page.keyboard.press('Enter');
  await expect(
    first.page.getByRole('heading', { level: 1, name: `${secondName}’s turn` }),
  ).toBeVisible();

  // The other phone hears it, once, and sees it as a row of its hints.
  await expect(second.page.getByRole('status').filter({ hasText: 'played' })).toHaveText(
    new RegExp(`^${firstName} played ${hint.toUpperCase()}\\. .* Your turn\\.$`),
  );
  await expect(second.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(
    second.page.getByRole('list', { name: `Hints from ${firstName}` }).getByRole('listitem'),
  ).toHaveCount(1);

  // A reload picks the game back up from the server.
  await second.page.reload();
  // The start screen says where the game stands before you go in.
  await expect(second.page.getByRole('heading', { name: 'Your turn' })).toBeVisible();
  await expect(
    second.page.getByText(/^Your word so far: \d of \d letters found\.$/),
  ).toBeAttached();
  // That hint was on the game screen before the reload, so none of its letters are tilted as new.
  await expect(second.page.locator('.word-so-far-row .tile--pending')).toHaveCount(0);
  await second.page.getByRole('button', { name: `Play with ${firstName}` }).click();
  await expect(second.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await expect(
    second.page.getByRole('list', { name: `Hints from ${firstName}` }).getByRole('listitem'),
  ).toHaveCount(1);

  // Until each has solved, nothing either phone received holds its own word.
  expect(first.received.join('\n')).not.toContain(firstWord);
  expect(second.received.join('\n')).not.toContain(secondWord);
  expect(first.received.join('\n')).toContain(secondWord);

  // Turn 2: the second player guesses their word.
  await second.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await second.page.keyboard.type(secondWord);
  await second.page.keyboard.press('Enter');
  await expect(
    first.page.getByRole('status').filter({ hasText: `${secondName} guessed` }),
  ).toHaveText(`${secondName} guessed ${secondWord.toUpperCase()}. Solved! Your turn.`);

  // Turn 3: hints can't help a solved partner, so the keys are on the first player's own word.
  await expect(first.page.getByRole('group', { name: 'Letters' })).toBeVisible();
  await first.page.keyboard.type(firstWord);
  const said = await headings(first.page);
  const counted = await headings(first.page, '.turn-dots');
  await first.page.keyboard.press('Enter');

  // Both phones celebrate, and move on to the results by themselves.
  await Promise.all(
    [first.page, second.page].map((p) =>
      expect(p.getByRole('heading', { level: 1, name: 'You solved it!' })).toBeVisible(),
    ),
  );
  for (const p of [first.page, second.page]) {
    await expect(p.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible();
    await expect(p.getByText('3 of 9 turns.')).toBeVisible();
    await expect(p.getByRole('button', { name: 'Play it again' })).toHaveCount(0);
  }
  // The game's over, so the winning phone never says it's anyone's turn on the way there.
  expect(await said()).toEqual(['Your turn', 'Solved!', 'You solved it!', 'Solved together']);
  // Nor does it count a turn that will never be played.
  expect(await counted()).toEqual(['3/9']);
  // Each phone's share card marks its own player as the sender.
  await expect(s.page.locator('.share-player')).toHaveText(['Me', 'Maya']);
  await expect(m.page.locator('.share-player')).toHaveText(['Me', 'Sam']);
  await expectNoAxeViolations(first.page);

  // It ends on tomorrow: one phone goes first, and the other can be told when they have.
  const [next, waiting, nextName] =
    firstSeatOn(addDays(today, 1)) === 1 ? [s.page, m.page, 'Sam'] : [m.page, s.page, 'Maya'];
  await expect(next.getByRole('region', { name: 'You go first tomorrow' })).toBeVisible();
  await expect(next.getByRole('button', { name: /^Notify me/ })).toHaveCount(0);
  await expect(
    waiting.getByRole('region', { name: `${nextName} goes first tomorrow` }),
  ).toBeVisible();
  const notify = waiting.getByRole('button', { name: `Notify me when ${nextName} plays` });
  if (info.project.name === 'iphone') {
    await notify.click();
    const steps = waiting.locator('dialog', { hasText: 'Add to Home Screen' });
    await expect(steps).toBeVisible();
    await steps.getByRole('button', { name: 'Close' }).click();
    await expect(steps).toBeHidden();
  } else {
    // Push services can't be reached from a test, so the browser's part is stood in for.
    await waiting.evaluate(() => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/e2e';
      const made = {
        endpoint,
        toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
      };
      PushManager.prototype.subscribe = () => Promise.resolve(made as unknown as PushSubscription);
      Notification.requestPermission = () => Promise.resolve('granted');
    });
    await notify.click();
    await expect(waiting.getByText(`We’ll tell you when ${nextName} plays.`)).toBeFocused();
    await expect(notify).toHaveCount(0);
  }

  await first.page.getByRole('button', { name: 'All stats' }).click();
  await expect(first.page.getByRole('heading', { level: 1, name: 'Stats' })).toBeFocused();
  expect(await first.page.evaluate(() => scrollY)).toBe(0);
  await expect(first.page.getByRole('heading', { level: 1, name: 'Stats' })).toBeFocused();
  // The game is already in the team's lifetime stats.
  await expect(stat(first.page, 'Played')).toHaveText('1');
  await expect(stat(first.page, 'Solved')).toHaveText('100%');
  await expect(stat(first.page, 'Streak')).toHaveText('1');
  for (const row of [`Turn 2: you 0, ${secondName} 1`, `Turn 3: you 1, ${secondName} 0`]) {
    await expect(first.page.getByRole('button', { name: row })).toBeVisible();
  }
  // This phone's player is on the left. Their one hint was the only one, and it was all it took.
  const players = first.page.getByRole('table', { name: 'Each of you' });
  for (const [row, mine, theirs] of [
    ['Words solved', '1/1', '1/1'],
    ['One-hint solves', '0', '1'],
    ['Best hint of the day', '1', '0'],
  ] as const) {
    await expect(players.getByRole('row', { name: row }).getByRole('cell')).toHaveText([
      mine,
      theirs,
    ]);
  }
  await expect(first.page.getByRole('region', { name: 'Best hint ever' })).toContainText(
    new RegExp(`Your [A-Z]+ for ${secondWord.toUpperCase()} `),
  );
  await expectNoAxeViolations(first.page);
  await first.page.getByRole('button', { name: 'Back' }).click();
  await expect(
    first.page.getByRole('heading', { level: 1, name: 'Solved together' }),
  ).toBeVisible();
  // Back where they left it, partway down.
  await expect(first.page.getByRole('button', { name: 'All stats' })).toBeInViewport();
  await s.close();
  await m.close();
});

test('sends the first hint with the invite, and the friend opens it on their turn', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await copyInsteadOfShare(s.page);

  await s.page.goto('/');
  const hint = await startWithHint(s.page);
  await s.page.keyboard.type(hint.slice(0, 2));
  await s.page.keyboard.press('Enter');
  await expect(s.page.getByRole('alert')).toHaveText('A hint needs at least 3 letters.');
  await s.page.keyboard.type(hint.slice(2));
  await expectNoAxeViolations(s.page);
  await s.page.keyboard.press('Enter');
  await expect(s.page.getByRole('heading', { level: 1, name: 'Now send it' })).toBeFocused();
  // Back keeps the letters, to change the hint.
  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: `Play ${hint.toUpperCase()}` }).click();
  await opened(s.page, 'Now send it');
  // The hint stays in view while they sign it.
  await expect(s.page.getByText(`Your hint: ${hint.toUpperCase()}`)).toBeAttached();
  await expect(s.page.locator('.tile-row .tile')).toHaveText(Array.from(hint.toUpperCase()));
  await s.page.getByLabel('Your name').fill('Sam');
  await expectNoAxeViolations(s.page);
  await s.page.getByRole('button', { name: 'Copy the invite' }).click();
  await expect(
    s.page.getByRole('heading', { level: 1, name: 'Copied. Now send it' }),
  ).toBeVisible();
  await expectNoAxeViolations(s.page);

  // The invite shows the hint's colors, never its letters.
  const copied = await s.page.evaluate(() => (window as unknown as { copied: string }).copied);
  const [line, squares, link = ''] = copied.split('\n');
  expect(line).toBe('I left you a hint in 2 Down. Your turn.');
  expect(Array.from(squares ?? '')).toHaveLength(hint.length);

  // Or just the link, for pasting into a browser, where there's no share sheet.
  await s.page.getByRole('button', { name: 'Copy just the link' }).click();
  await expect
    .poll(() => s.page.evaluate(() => (window as unknown as { copied: string }).copied))
    .toBe(link);

  // Coming back later finds it still waiting.
  await s.page.reload();
  await s.page.getByRole('button', { name: 'See your invite' }).click();
  await expect(
    s.page.getByRole('heading', { level: 1, name: 'Your hint is ready to send' }),
  ).toBeVisible();

  // Pasted with its message on the end, the link still opens.
  await m.page.goto(encodeURI(`${new URL(link).pathname} ${line ?? ''} ${squares ?? ''}`));
  await expect(
    m.page.getByRole('heading', { level: 1, name: 'Sam left you a hint' }),
  ).toBeFocused();
  await expect(m.page.getByRole('heading', { level: 2, name: 'Your secret word' })).toBeVisible();
  await expectNoAxeViolations(m.page);
  // Maya is new here, so nobody asks her name yet.
  await expect(m.page.getByLabel('Your name')).toHaveCount(0);
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();

  // Straight to Maya's turn, whoever would have gone first today. It's her first
  // ever, so it's only about giving Sam a hint, with Sam's own still in view.
  await opened(m.page, 'Now give Sam a hint');
  await expect(m.page.getByText(`Sam’s hint for you: ${hint.toUpperCase()}`)).toBeAttached();
  await expect(m.page.getByRole('region', { name: 'Sam’s word' })).toBeVisible();
  await expect(m.page.getByRole('region')).toHaveCount(1);
  await expectNoAxeViolations(m.page);
  // She hasn't joined, so Sam is still waiting.
  await expect(
    s.page.getByRole('heading', { level: 1, name: 'Your hint is ready to send' }),
  ).toBeVisible();
  await m.page.keyboard.type('ab');
  await m.page.keyboard.press('Enter');
  await expect(m.page.getByRole('alert')).toBeVisible();
  await m.page.keyboard.press('Backspace');
  await m.page.keyboard.press('Backspace');

  const reply = await answerTo(m.page, new URL(link).pathname.split('/').at(-1) ?? '');
  await m.page.keyboard.type(reply);
  await expectNoAxeViolations(m.page);

  // Back to look at Sam's hint again, and the letters stay on the rack.
  await m.page.getByRole('button', { name: 'Back' }).click();
  await opened(m.page, 'Sam left you a hint');
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m.page, 'Now give Sam a hint');
  await m.page.getByRole('button', { name: `Play ${reply.toUpperCase()}` }).click();

  // Now she says who she is, and that joins her and plays the hint.
  await opened(m.page, 'Send it to Sam');
  await expectNoAxeViolations(m.page);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Send to Sam' }).click();

  // Her turn is played, so from here on both words share the screen.
  await opened(m.page, 'Sam’s turn');
  await expect(m.page.getByRole('region')).toHaveCount(2);
  await expect(s.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await m.page.reload();
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m.page, 'Sam’s turn');
  // The words aren't the day's, which neither of them has seen anything of.
  for (const { received } of [s, m]) {
    expect(received.join('\n')).not.toMatch(new RegExp(`${samWord}|${mayaWord}`));
  }
  await Promise.all([s.close(), m.close()]);
});

/** Sam's team over the API, with a hint waiting in the invite. */
async function inviteWithHint(sam: Page): Promise<string> {
  const opening = (await (await sam.request.get('/api/opening')).json()) as {
    puzzle: string;
    view: { hand: string[] };
  };
  const started = await sam.request.post('/api/team', {
    data: {
      name: 'Sam',
      timeZone: 'UTC',
      hint: { puzzle: opening.puzzle, word: hintIn(opening.view) },
    },
  });
  return ((await started.json()) as { invite: string }).invite;
}

/** Counts the tiles that fly on a page from here on. */
async function countFlights(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const seen = window as unknown as { flights: number };
    seen.flights = 0;
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof Element && node.matches('.tile-flying')) seen.flights++;
    }).observe(document, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { flights: number }).flights);
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`lands the hint as an invite opens, only the first time, motion: ${reducedMotion}`, async ({
    browser,
  }, info) => {
    const s = await phone(browser, info);
    const m = await phone(browser, info);
    const invite = await inviteWithHint(s.page);
    await m.page.emulateMedia({ reducedMotion });
    const flights = await countFlights(m.page);
    await m.page.goto(`/hint/${invite}`);
    await opened(m.page, 'Sam left you a hint');
    const tiles = await m.page.locator('[data-row] .tile').count();
    const landed = reducedMotion === 'reduce' ? 0 : tiles;
    expect(await flights()).toBe(landed);

    // There's no need to wait for it.
    await m.page.getByRole('button', { name: 'Play with Sam' }).click();
    await opened(m.page, 'Now give Sam a hint');
    await m.page.getByRole('button', { name: 'Back' }).click();
    await opened(m.page, 'Sam left you a hint');
    await expect(m.page.locator('.tile-flying')).toHaveCount(0);
    expect(await flights()).toBe(landed);
    await Promise.all([s.close(), m.close()]);
  });
}

test('sends the hint’s tiles off once the invite is shared', async ({ browser }, info) => {
  const s = await phone(browser, info);
  await s.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  const flights = await countFlights(s.page);
  await s.page.goto('/');
  const hint = await startWithHint(s.page);
  await s.page.keyboard.type(hint);
  await s.page.keyboard.press('Enter');
  await opened(s.page, 'Now send it');
  await s.page.getByLabel('Your name').fill('Sam');
  const before = await flights();
  await s.page.getByRole('button', { name: 'Send to a friend' }).click();
  await opened(s.page, 'Your hint is on its way');
  await expect.poll(flights).toBe(before + hint.length);
  // Copies go, and the hint stays.
  await expect(s.page.locator('.tile-flying')).toHaveCount(0);
  await expect(s.page.locator('.tile-row .tile')).toHaveText(Array.from(hint.toUpperCase()));
  await s.close();
});

test('shows your hint on your own invite, and sends it again from there', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const invite = await inviteWithHint(s.page);
  await s.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        (window as unknown as { shared: ShareData }).shared = data;
        return Promise.resolve();
      },
    });
  });
  await s.page.goto(`/hint/${invite}`);
  await opened(s.page, 'This is your own invite');
  const [team] = (await (await s.page.request.get('/api/teams')).json()) as {
    hint?: { word: string };
  }[];
  const letters = Array.from(team?.hint?.word.toUpperCase() ?? '');
  expect(letters.length).toBeGreaterThan(0);
  await expect(s.page.locator('.tile-row .tile')).toHaveText(letters);

  await s.page.getByRole('button', { name: 'Send to a friend' }).click();
  await expect(s.page.getByRole('button', { name: 'Send it again' })).toBeVisible();
  const shared = await s.page.evaluate(() => (window as unknown as { shared: ShareData }).shared);
  expect(shared.url).toMatch(new RegExp(`/hint/${invite.replace('.', '\\.')}$`));
  expect(shared.text).toMatch(/^I left you a hint in 2 Down\. Your turn\./);

  await s.page.getByRole('button', { name: 'Back' }).click();
  await expect(s.page).toHaveURL(/\/$/);
  await s.close();
});

test('copies your own invite where there is no share sheet, and says if it couldn’t', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const invite = await inviteWithHint(s.page);
  await s.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    let tries = 0;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => {
          if (++tries === 1) return Promise.reject(new Error('blocked'));
          (window as unknown as { copied: string }).copied = text;
          return Promise.resolve();
        },
      },
    });
  });
  await s.page.goto(`/hint/${invite}`);
  await s.page.getByRole('button', { name: 'Copy the invite' }).click();
  await expect(s.page.getByRole('alert')).toHaveText('Couldn’t copy the invite. Try again.');
  await s.page.getByRole('button', { name: 'Copy the invite' }).click();
  await expect(s.page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(s.page.getByRole('alert')).toHaveCount(0);
  expect(await s.page.evaluate(() => (window as unknown as { copied: string }).copied)).toContain(
    `/hint/${invite}`,
  );
  await s.close();
});

test('keeps a new friend’s hint if joining didn’t play it and the connection drops', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const invite = await inviteWithHint(s.page);
  const reply = await answerTo(m.page, invite);
  await m.page.route('**/api/join', (route) => {
    const { code, name } = route.request().postDataJSON() as { code: string; name: string };
    return route.continue({ postData: { code, name } });
  });
  let dropped = false;
  await m.page.routeWebSocket(/\/api\/room/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      if (dropped || !String(message).includes('"move"')) {
        server.send(message);
        return;
      }
      dropped = true;
      void ws.close();
      void server.close();
    });
  });

  await m.page.goto(`/join/${invite}`);
  await opened(m.page, 'Sam left you a hint');
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m.page, 'Now give Sam a hint');
  await m.page.keyboard.type(reply);
  await m.page.keyboard.press('Enter');
  await opened(m.page, 'Send it to Sam');
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Send to Sam' }).click();

  // She has joined, and it's still her turn, with the same letters on the rack.
  await opened(m.page, 'Now give Sam a hint');
  const play = m.page.getByRole('button', { name: `Play ${reply.toUpperCase()}` });
  await expect(play).toBeVisible();
  // Closing the app keeps her place too.
  await m.page.reload();
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m.page, 'Now give Sam a hint');
  await play.click();
  await opened(m.page, 'Sam’s turn');
  await Promise.all([s.close(), m.close()]);
});

test('keeps the sender’s name on a new friend’s first hint while the game connects', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const invite = await inviteWithHint(s.page);
  // Hold back everything the game room says, so the joined-but-not-connected moment lasts.
  const held: (() => void)[] = [];
  let holding = true;
  await m.page.routeWebSocket(/\/api\/room/, (ws) => {
    ws.connectToServer().onMessage((message) => {
      if (holding) {
        held.push(() => {
          ws.send(message);
        });
      } else ws.send(message);
    });
  });

  await m.page.goto(`/join/${invite}`);
  await opened(m.page, 'Sam left you a hint');
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m.page, 'Now give Sam a hint');
  await m.page.keyboard.type(await answerTo(m.page, invite));
  await m.page.keyboard.press('Enter');
  await opened(m.page, 'Send it to Sam');
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Send to Sam' }).click();

  await expect.poll(() => held.length).toBeGreaterThan(0);
  await expect(m.page.getByRole('button', { name: 'Sending' })).toBeVisible();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText('Send it to Sam');
  await expect(m.page.getByText('So Sam knows who’s playing.')).toBeVisible();
  await expect(m.page.getByText('You joined Sam.')).toBeAttached();

  holding = false;
  for (const release of held) release();
  await opened(m.page, 'Sam’s turn');
  await Promise.all([s.close(), m.close()]);
});

test('tells a new friend when someone else took the invite first', async ({ browser }, info) => {
  const phones = await Promise.all([0, 1, 2].map(() => phone(browser, info)));
  const [s, m, n] = phones.map((p) => p.page) as [Page, Page, Page];
  const invite = await inviteWithHint(s);
  // Sam's own phone can't look at the friend's side: it has Sam's word in it.
  expect((await s.request.get(`/api/join/${invite}/turn`)).status()).toBe(403);
  await m.goto(`/join/${invite}`);
  await opened(m, 'Sam left you a hint');
  await m.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m, 'Now give Sam a hint');
  await m.keyboard.type(await answerTo(m, invite));
  await m.keyboard.press('Enter');
  await opened(m, 'Send it to Sam');
  await n.request.post('/api/join', { data: { code: invite, name: 'Nat' } });
  await m.getByLabel('Your name').fill('Maya');
  await m.getByRole('button', { name: 'Send to Sam' }).click();
  await opened(m, 'Someone got here first');
  await expectNoAxeViolations(m);
  expect((await m.request.get(`/api/join/${invite}/turn`)).status()).toBe(410);

  // The way on is a hint back, and that makes the two of them a pair.
  const tiles = m.waitForResponse(/\/api\/opening$/);
  await m.getByRole('button', { name: 'Play with Sam' }).click();
  await opened(m, 'Start with a hint');
  await m.keyboard.type(
    hintIn(((await (await tiles).json()) as { view: { hand: string[] } }).view),
  );
  await m.keyboard.press('Enter');
  await opened(m, 'Now send it');
  await Promise.all(phones.map((p) => p.close()));
});

test('sends a link by the share sheet where there is one, and shows a code only when asked', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  await s.page.addInitScript(() => {
    const shared: ShareData[] = [];
    Object.defineProperty(navigator, 'share', {
      value: (data: ShareData) => {
        shared.push(data);
        return Promise.resolve();
      },
    });
    Object.assign(window, { shared });
  });
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await s.page.getByRole('button', { name: 'Just send a link' }).click();
  await s.page.getByLabel('Your name').fill('Sam');
  await s.page.getByRole('button', { name: 'Start a team' }).click();
  await opened(s.page, 'Invite your partner');
  // The share sheet has Copy in it.
  await expect(s.page.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
  await s.page.getByRole('button', { name: 'Share link' }).click();
  const url = await s.page.evaluate(
    () => (window as unknown as { shared: ShareData[] }).shared[0]?.url,
  );
  expect(url).toMatch(/\/join\/[\w-]+\.[\w-]+$/);

  await expect(s.page.locator('.short-code-tiles')).toHaveCount(0);
  await s.page.getByRole('button', { name: 'Same room? Use a code' }).click();
  await expect(s.page.locator('.short-code')).toBeFocused();
  await expect(s.page.locator('.short-code-tiles')).toBeVisible();
  await expect(s.page.getByRole('button', { name: 'Same room? Use a code' })).toHaveCount(0);
  await s.close();
});

test('says whose link expired, and offers a round alone', async ({ browser }, info) => {
  const m = await phone(browser, info);
  await m.page.route('**/api/join/*', (route) =>
    route.fulfill({ status: 410, json: { error: 'This link has expired', from: 'Sam' } }),
  );
  await m.page.goto('/join/sample.invite');
  await opened(m.page, 'Sam’s link has expired');
  await expectNoAxeViolations(m.page);
  await m.page.getByRole('button', { name: 'Try a round on your own' }).click();
  await opened(m.page, 'Two hints are in');
  await m.close();
});

test('plays a solo round while the invite waits, and can take the invite back', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  await copyInsteadOfShare(s.page);
  const { page } = s;
  await page.goto('/');
  await page.keyboard.type(await startWithHint(page));
  await page.keyboard.press('Enter');
  await opened(page, 'Now send it');
  await page.getByLabel('Your name').fill('Sam');
  await page.getByRole('button', { name: 'Copy the invite' }).click();
  await page.getByRole('button', { name: 'Try a round on your own' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two hints are in' })).toBeFocused();
  await page.keyboard.type('pancake');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: /^Got it/ })).toBeFocused();
  await page.keyboard.type('coast');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Back to your invite' }).click();

  const teams = (await (await page.request.get('/api/teams')).json()) as { invite: string }[];
  // Taking it back is under Your team, not on the waiting screen.
  await expect(page.getByRole('button', { name: 'Cancel this invite' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Your team' }).click();
  await page.getByRole('button', { name: 'Cancel this invite' }).click();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Cancel invite', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  const gone = await page.request.get(`/api/join/${teams[0]?.invite ?? ''}`);
  expect(gone.status()).toBe(410);
  await s.close();
});

for (const when of ['partway through the round', 'while its last screen is up'] as const) {
  test(`leads from the solo round to the game with a friend who joins ${when}`, async ({
    browser,
  }, info) => {
    const s = await phone(browser, info);
    const m = await phone(browser, info);
    await copyInsteadOfShare(s.page);
    await playedBefore(m.page);
    const { page } = s;
    await page.goto('/');
    await page.keyboard.type(await startWithHint(page));
    await page.keyboard.press('Enter');
    await opened(page, 'Now send it');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Copy the invite' }).click();
    await page.getByRole('button', { name: 'Try a round on your own' }).click();
    await opened(page, 'Two hints are in');

    const joins = async () => {
      const teams = (await (await page.request.get('/api/teams')).json()) as { invite: string }[];
      const joined = await m.page.request.post('/api/join', {
        data: { code: teams[0]?.invite, name: 'Maya' },
      });
      expect(joined.ok()).toBe(true);
      await expect(page.getByRole('status').filter({ hasText: 'Maya joined.' })).toBeAttached();
    };
    const finish = async () => {
      await page.keyboard.type('cake');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: /^Got it/ })).toBeFocused();
      await page.keyboard.type('coast');
      await page.keyboard.press('Enter');
      // They watch the guess, then the win plays.
      await page.getByRole('button', { name: 'See the results' }).click();
    };

    await page.keyboard.type('pan');
    if (when === 'partway through the round') {
      await joins();
      // Sam stays in the round, with the letters they had down.
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Two hints are in');
      await finish();
    } else {
      await finish();
      await expect(page.getByRole('heading', { level: 1, name: 'That’s the game' })).toBeFocused(
        WIN,
      );
      const place = () => page.locator('.first-actions .button--primary').boundingBox();
      await expectNoAxeViolations(page);
      const before = await place();
      await joins();
      expect(await place()).toEqual(before);
    }

    await expect(page.getByRole('heading', { level: 1, name: 'Maya joined' })).toBeVisible(WIN);
    await expect(page.getByText('Your real game is ready to play.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to your invite' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Play a game with a bot' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    const dissolved = await dissolves(page);
    await page.getByRole('button', { name: 'Play with Maya' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Maya’s turn');
    expect(await dissolved()).toEqual([['Maya joined', 'Maya’s turn']]);
    await Promise.all([s.close(), m.close()]);
  });
}

test('celebrates for a partner who opens the win later, once', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  const first = { ...m, word: mayaWord };
  const second = { ...s, word: samWord };
  await first.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await first.page.keyboard.type(first.word);
  await first.page.keyboard.press('Enter');
  await expect(second.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();

  // The first player puts their phone away, and the second solves the last word.
  await first.page.goto('about:blank');
  await second.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await second.page.keyboard.type(second.word);
  await second.page.keyboard.press('Enter');
  const cheer = { level: 1, name: 'You solved it!' } as const;
  const results = { level: 1, name: 'Solved together' } as const;
  await expect(second.page.getByRole('heading', cheer)).toBeFocused();
  await expect(second.page.getByText(/^You and (Sam|Maya), in 2 turns\.$/)).toBeVisible();
  // A tap anywhere skips ahead.
  await second.page.getByRole('button', { name: 'See the results' }).click();
  await expect(second.page.getByRole('heading', results)).toBeFocused();

  await first.page.goto('/play');
  await expect(first.page.getByRole('heading', cheer)).toBeVisible();
  await expect(first.page.getByRole('heading', results)).toBeVisible();
  await first.page.goto('/play');
  await expect(first.page.getByRole('heading', { level: 1 })).toHaveText('Solved together');
  await s.close();
  await m.close();
});

test('goes from an invite’s game to today’s puzzle, with no blank page between', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  // Lets a slow connection be played: while holding, Sam's room doesn't open.
  let holding = false;
  let connect!: () => void;
  const held = new Promise<void>((resolve) => {
    connect = resolve;
  });
  await s.page.routeWebSocket(/\/api\/room/, async (ws) => {
    if (holding) await held;
    ws.connectToServer();
  });
  interface Opening {
    view: { words: Record<1 | 2, string> };
  }
  const opening = (await (await s.page.request.get('/api/opening')).json()) as Opening;
  const mayasWord = opening.view.words[2];
  const invite = await inviteWithHint(s.page);
  const turn = await m.page.request.get(`/api/join/${invite}/turn`);
  const samsWord = ((await turn.json()) as Opening).view.words[1];

  // Maya has played before, so she can guess right away.
  await playedBefore(m.page);
  await m.page.goto(`/join/${invite}`);
  await opened(m.page, 'Sam left you a hint');
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await expect(m.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  // Nothing marks it as a different kind of game.
  await expect(m.page.locator('.top-bar-tag')).toHaveCount(0);
  await m.page.getByRole('button', { name: /^Guess your word/ }).focus();
  await m.page.keyboard.type(mayasWord);
  await m.page.keyboard.press('Enter');

  // Sam finds it from the start screen, and it ends as any day's game does.
  await s.page.goto('/');
  await expect(s.page.getByText(/6 letters each$/)).toBeVisible();
  await s.page.getByRole('button', { name: 'Play with Maya' }).click();
  await expect(s.page.getByRole('heading', { level: 1, name: 'Your turn' })).toBeVisible();
  await s.page.keyboard.type(samsWord);
  await s.page.keyboard.press('Enter');
  for (const { page } of [s, m]) {
    await expect(page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible(WIN);
    await expect(page.getByRole('region', { name: 'Share your result' })).toBeVisible();
    // Neither has had the day's puzzle, so it's next.
    await expect(page.getByRole('region', { name: 'The daily is open' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play the daily' })).toBeVisible();
  }
  // Its card has the date, since the number belongs to the day's puzzle.
  await expect(s.page.locator('.share-card-head')).not.toContainText(puzzleLabel(today) ?? '');
  await expectNoAxeViolations(s.page);

  // It counts like a day's game.
  await s.page.getByRole('button', { name: 'All stats' }).click();
  await expect(stat(s.page, 'Played')).toHaveText('1');
  await expect(stat(s.page, 'Streak')).toHaveText('1');
  // Sam looks at another app and comes back. The results are still there under the stats.
  await s.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await s.page.waitForTimeout(500);
  await s.page.getByRole('button', { name: 'Back' }).click();
  await expect(s.page.getByRole('heading', { level: 1, name: 'Solved together' })).toBeVisible();

  // Then it's on to today's. There's no blank page while it opens.
  holding = true;
  await s.page.getByRole('button', { name: 'Play the daily' }).click();
  await expect(s.page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  connect();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await expect(s.page.getByRole('list', { name: /^Hints/ })).toHaveCount(0);
  await m.page.getByRole('button', { name: 'Play the daily' }).click();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  for (const { received } of [s, m]) {
    expect(received.join('\n')).toContain(`"lengths":{"1":${String(samWord.length)}`);
  }
  await Promise.all([s.close(), m.close()]);
});

/** Locks the phone, or unlocks it, as far as the page can tell. */
async function setVisible(page: Page, visible: boolean) {
  await page.evaluate(
    (state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    },
    visible ? 'visible' : 'hidden',
  );
}

test('plays through the day: text them, try out a hint, and find it still there', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await copyInsteadOfShare(s.page);
  await copyInsteadOfShare(m.page);
  await pair(s.page, m.page);
  const [first, second] = [m.page, s.page];
  const [firstName, secondName] = ['Maya', 'Sam'];
  const [forFirst, forSecond] = (puzzle?.words ?? []).map(hintFrom);
  const hints = [forFirst, forSecond];
  const [firstHint = '', secondHint = ''] = hints;

  await expect(second.getByRole('button', { name: `${firstName} is playing…` })).toBeDisabled();
  await setVisible(second, false);
  await first.keyboard.type(firstHint);
  await first.keyboard.press('Enter');

  // They aren't looking, so the button brings them back.
  await first.getByRole('button', { name: `Copy link for ${secondName}` }).click();
  await expect(first.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const copied = await first.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(new URL(copied).pathname).toMatch(/^\/play\/[\w-]+$/);

  // A hint tried out while waiting isn't sent, and survives the app closing.
  await first.keyboard.type(firstHint);
  await expectNoAxeViolations(first);
  await first.reload();
  await first.getByRole('button', { name: `Play with ${secondName}` }).click();
  await expect(
    first.getByRole('heading', { level: 1, name: `${secondName}’s turn` }),
  ).toBeVisible();
  await expect(
    first.getByRole('list', { name: `Hints you gave ${secondName}` }).getByRole('listitem'),
  ).toHaveCount(1);

  await setVisible(second, true);
  await expect(first.getByRole('button', { name: `${secondName} is playing…` })).toBeDisabled();
  await second.keyboard.type(secondHint);
  await second.keyboard.press('Enter');
  await expect(
    first.getByRole('button', { name: `Play ${firstHint.toUpperCase()}` }),
  ).toBeEnabled();
  // Their turn came, and still nothing was sent for them.
  await expect(
    first.getByRole('list', { name: `Hints you gave ${secondName}` }).getByRole('listitem'),
  ).toHaveCount(1);

  // Opened again, the game says what they played while it was closed.
  await first.reload();
  await first.getByRole('button', { name: `Play with ${secondName}` }).click();
  await expect(first.getByRole('status').filter({ hasText: `${secondName} played` })).toHaveText(
    new RegExp(`^${secondName} played ${secondHint.toUpperCase()}\\. .* Your turn\\.$`),
  );

  // Play goes away once it's their turn, so focus moves to the heading that says so.
  await first.getByRole('button', { name: 'Delete last letter' }).click({ delay: 800 });
  const another = await shortHint(first);
  await first.keyboard.type(another);
  await first.getByRole('button', { name: `Play ${another.toUpperCase()}` }).focus();
  await first.keyboard.press('Enter');
  await expect(
    first.getByRole('heading', { level: 1, name: `${secondName}’s turn` }),
  ).toBeFocused();
  await Promise.all([s.close(), m.close()]);
});

test('explains the Home Screen on an iPhone, and never on Android', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  // Push services can't be reached from a test, so the browser's part is stood in for.
  for (const { page } of [s, m]) {
    await page.addInitScript(() => {
      if (!('PushManager' in window)) return;
      const made = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/e2e',
        toJSON: () => ({
          endpoint: 'https://fcm.googleapis.com/fcm/send/e2e',
          keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
        }),
      };
      PushManager.prototype.subscribe = () => Promise.resolve(made as unknown as PushSubscription);
      Notification.requestPermission = () => Promise.resolve('granted');
    });
  }
  await pair(s.page, m.page);
  const [waiting, playing] = [s.page, 'Maya'];
  const bell = waiting.getByRole('button', { name: `Notify me when ${playing} plays` });
  const steps = waiting.locator('dialog', { hasText: 'Add to Home Screen' });
  if (info.project.name === 'iphone') {
    // Too short for all the steps, so they scroll, and open at the top.
    await waiting.setViewportSize({ width: 320, height: 568 });
    await bell.click();
    await expect(steps).toBeVisible();
    expect(await steps.evaluate((sheet) => sheet.scrollTop)).toBe(0);
    // Share is Safari's, not the game's, so there's a picture of where.
    await expect(steps.getByText(/Safari’s address bar/)).toBeVisible();
    await expect(steps.locator('.safari-bar')).toBeVisible();
    await expectNoAxeViolations(waiting);
    await steps.getByRole('button', { name: 'Close' }).click();
    await expect(steps).toBeHidden();
  } else {
    await expect(bell).toHaveAttribute('aria-pressed', 'false');
    await bell.click();
    await expect(bell).toHaveAttribute('aria-pressed', 'true');
    await expect(steps).toHaveCount(0);
    await expectNoAxeViolations(waiting);
  }
  await Promise.all([s.close(), m.close()]);
});

test('says how to allow notifications once they’re declined, and turns them off again', async ({
  browser,
}, info) => {
  test.skip(info.project.name === 'iphone', 'An iPhone’s browser can’t ask; see the test above.');
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  for (const { page } of [s, m]) {
    await page.addInitScript(() => {
      let allowed: NotificationPermission = 'denied';
      let made: object | null = null;
      Object.assign(window, { allow: () => (allowed = 'granted') });
      Object.defineProperty(Notification, 'permission', { get: () => allowed });
      Notification.requestPermission = () => Promise.resolve(allowed);
      const endpoint = 'https://fcm.googleapis.com/fcm/send/e2e';
      PushManager.prototype.subscribe = () => {
        made = {
          endpoint,
          toJSON: () => ({
            endpoint,
            keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
          }),
          unsubscribe: () => {
            made = null;
            return Promise.resolve(true);
          },
        };
        return Promise.resolve(made as PushSubscription);
      };
      PushManager.prototype.getSubscription = () =>
        Promise.resolve(made as PushSubscription | null);
    });
  }
  await pair(s.page, m.page);
  const [waiting, playing] = [s.page, 'Maya'];
  const bell = waiting.getByRole('button', { name: `Notify me when ${playing} plays` });
  await bell.click();
  await expect(waiting.getByRole('alert')).toHaveText(
    'Notifications are blocked. Allow them for 2 Down in your phone’s settings.',
  );
  await expect(bell).toHaveAttribute('aria-pressed', 'false');

  // Allowed after all: the server hears about it, and hears again when they're turned off.
  await waiting.evaluate(() => {
    (window as unknown as { allow: () => void }).allow();
  });
  const told = waiting.waitForResponse('**/api/push');
  await bell.click();
  await expect(bell).toHaveAttribute('aria-pressed', 'true');
  await expect(waiting.getByRole('alert')).toHaveCount(0);
  expect((await told).ok()).toBe(true);
  const stopped = waiting.waitForResponse('**/api/push/stop');
  await bell.click();
  await expect(bell).toHaveAttribute('aria-pressed', 'false');
  expect((await stopped).ok()).toBe(true);
  await Promise.all([s.close(), m.close()]);
});

test('opens today’s game from a notice about one that has closed', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  const { id } = (await (await s.page.request.get('/api/team')).json()) as { id: string };
  // Two days old, and one from yesterday that nobody had started.
  for (const day of [addDays(today, -2), addDays(today, -1), 'nonsense']) {
    s.received.length = 0;
    await s.page.goto(`/play/${id}?day=${day}`);
    await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
    await expect(s.page).toHaveURL(/\/$/);
    expect(s.received.join()).toContain(`"date":"${today}"`);
  }
  await Promise.all([s.close(), m.close()]);
});

test('offers yesterday’s unfinished game in the same card as today’s', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  // The server's clock can't be moved, so today's game stands in for last night's.
  await s.page.route('**/api/team/today?*', async (route) => {
    const now = (await (await route.fetch()).json()) as { view: object };
    await route.fulfill({
      json: { ...now, view: null, yesterday: { date: addDays(today, -1), view: now.view } },
    });
  });
  await s.page.goto('/');
  const card = s.page.getByRole('region').filter({ hasText: 'Playing with' });
  await expect(card.getByRole('button', { name: 'Play with Maya' })).toBeVisible();
  await expect(card.getByRole('button', { name: /yesterday’s game$/ })).toBeVisible();
  await expectNoAxeViolations(s.page);
  const room = s.page.waitForEvent('websocket');
  await card.getByRole('button', { name: /yesterday’s game$/ }).click();
  expect((await room).url()).toContain(`date=${addDays(today, -1)}`);
  await Promise.all([s.close(), m.close()]);
});

test('joins side by side with a four-letter code', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await s.page.getByRole('button', { name: 'Just send a link' }).click();
  await opened(s.page, 'Start a game with a friend');
  await s.page.getByLabel('Your name').fill('Sam');
  await s.page.getByRole('button', { name: 'Start a team' }).click();
  await s.page.getByRole('button', { name: 'Same room? Use a code' }).click();
  await expect(s.page.getByText('Works for 10 minutes.')).toBeVisible();
  await expectNoAxeViolations(s.page);
  const code = (await s.page.locator('.short-code-tiles .visually-hidden').textContent()) ?? '';
  expect(code).toMatch(/^[A-Z] [A-Z] [A-Z] [A-Z]$/);

  await m.page.goto('/');
  await m.page.getByRole('button', { name: 'Join with a code' }).click();
  await expect(m.page.getByRole('heading', { level: 1, name: 'Join with a code' })).toBeFocused();
  // A wrong code says so, and costs one of a handful of tries.
  const box = m.page.getByLabel('The 4 letters on your partner’s phone');
  await box.fill(code.replaceAll(' ', '') === 'BBBB' ? 'CCCC' : 'BBBB');
  await m.page.getByRole('button', { name: 'Next' }).click();
  await expect(m.page.getByRole('alert')).toHaveText(
    'That code doesn’t match. Check it on your partner’s phone.',
  );
  await expectNoAxeViolations(m.page);
  // Lowercase works too, and so do the spaces in a code read off as "B K T R".
  await box.fill(code.toLowerCase());
  await expect(box).toHaveValue(code.replaceAll(' ', ''));
  // The box is unseen, so a tap anywhere on the tiles still deletes from the end.
  await box.click({ position: { x: 8, y: 8 } });
  await box.press('Backspace');
  await expect(box).toHaveValue(code.replaceAll(' ', '').slice(0, 3));
  await box.pressSequentially(code.slice(-1));
  await m.page.getByRole('button', { name: 'Next' }).click();
  await expect(m.page.getByRole('heading', { level: 1, name: 'Sam invited you' })).toBeFocused();
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();

  // Maya has just joined, so goes first, and Sam waits.
  await opened(m.page, 'You go first. Give Sam a hint');
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText('Maya’s turn');
  await Promise.all([s.close(), m.close()]);
});

/** Starts a team by link and leaves the phone on its invite screen. Returns the link. */
async function invite(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await page.getByRole('button', { name: 'Just send a link' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Start a team' }).click();
  return (await page.locator('.invite-link-url').textContent()) ?? '';
}

test('leaves you joining another game when your own invite is taken up', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const a = await phone(browser, info);
  await playedBefore(m.page);
  const link = await invite(s.page, 'Sam');
  await invite(a.page, 'Alex');
  await a.page.getByRole('button', { name: 'Same room? Use a code' }).click();
  const code = (await a.page.locator('.short-code-tiles .visually-hidden').textContent()) ?? '';

  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Join with a code' }).click();
  // The heading takes focus as the screen opens: typing sooner would lose letters to it.
  await opened(s.page, 'Join with a code');
  const box = s.page.getByLabel('The 4 letters on your partner’s phone');
  await box.pressSequentially(code.replaceAll(' ', '').slice(0, 2));
  await expect(box).toHaveValue(code.replaceAll(' ', '').slice(0, 2));

  await m.page.goto(new URL(link).pathname);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();

  // Sam hears about it, and stays where they were, letters and all.
  await expect(s.page.getByRole('status').filter({ hasText: 'Maya joined' })).toBeAttached();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText('Join with a code');
  await expect(box).toHaveValue(code.replaceAll(' ', '').slice(0, 2));

  // And carries on into the other game.
  await box.pressSequentially(code.replaceAll(' ', '').slice(2));
  await s.page.getByRole('button', { name: 'Next' }).click();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText('Alex invited you');
  await s.page.getByRole('button', { name: 'Play with Alex' }).click();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$|goes first|go first/);
  await Promise.all([s.close(), m.close(), a.close()]);
});

test('leaves you on another invite when your own is taken up', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const a = await phone(browser, info);
  await playedBefore(m.page);
  const link = await invite(s.page, 'Sam');
  await invite(a.page, 'Alex');
  await a.page.getByRole('button', { name: 'Same room? Use a code' }).click();
  const code = (await a.page.locator('.short-code-tiles .visually-hidden').textContent()) ?? '';

  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Join with a code' }).click();
  await s.page.getByLabel('The 4 letters on your partner’s phone').fill(code.replaceAll(' ', ''));
  await s.page.getByRole('button', { name: 'Next' }).click();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText('Alex invited you');

  await m.page.goto(new URL(link).pathname);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();

  await expect(s.page.getByRole('status').filter({ hasText: 'Maya joined' })).toBeAttached();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText('Alex invited you');
  await Promise.all([s.close(), m.close(), a.close()]);
});

test('keeps the invite on screen while the game opens, never saying the link is bad', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  let connect!: () => void;
  const held = new Promise<void>((resolve) => {
    connect = resolve;
  });
  await m.page.routeWebSocket(/.*/, async (ws) => {
    await held;
    ws.connectToServer();
  });
  await pair(s.page, m.page);
  await expect(m.page.getByRole('button', { name: 'Joining' })).toBeDisabled();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText('Sam invited you');
  connect();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await Promise.all([s.close(), m.close()]);
});

test('copies just the link of a first invite, even where there’s a share sheet', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  await copyInsteadOfShare(s.page, { shareSheet: true });
  await s.page.goto('/');
  await s.page.keyboard.type(await startWithHint(s.page));
  await s.page.keyboard.press('Enter');
  await opened(s.page, 'Now send it');
  await s.page.getByLabel('Your name').fill('Sam');
  await expect(s.page.getByRole('button', { name: 'Send to a friend' })).toBeVisible();
  await s.page.getByRole('button', { name: 'Copy just the link' }).click();
  await opened(s.page, 'Copied. Now send it');
  // The waiting screen leaves copying to the share sheet.
  await expect(s.page.getByRole('button', { name: 'Copy just the link' })).toHaveCount(0);
  const copied = await s.page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(copied).toMatch(/^http\S+\/hint\/[\w-]+\.[\w-]+$/);
  await s.close();
});

test('refuses a join link the second time', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const link = await pair(s.page, m.page);

  const other = await phone(browser, info);
  await other.page.goto(new URL(link).pathname);
  await expect(
    other.page.getByRole('heading', { level: 1, name: 'Someone got here first' }),
  ).toBeFocused();
  await expect(other.page.getByRole('button', { name: 'Play with Sam' })).toBeVisible();
  // It could also be the one who joined, in another browser.
  await expect(
    other.page.getByText(
      'Ask Sam for a new link. It’s under Your team, in the menu on Sam’s start screen.',
    ),
  ).toBeVisible();

  // The one who joined with it goes straight back to their game.
  await m.page.goto(new URL(link).pathname);
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await expect(m.page).toHaveURL(/\/$/);
  await Promise.all([s.close(), m.close(), other.close()]);
});

test('puts a player who reopens a used link back in their game with a new one', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const elsewhere = await phone(browser, info);
  const used = await pair(s.page, m.page);
  await expect(s.page.locator('.turn')).toBeVisible();
  await s.page.keyboard.type(await shortHint(s.page));
  await s.page.keyboard.press('Enter');
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText('Your turn');
  const game = async (page: Page) =>
    ((await (await page.request.get('/api/team/today')).json()) as { view: unknown }).view;
  const before = await game(m.page);

  // Maya, in a browser that doesn't have the game.
  await elsewhere.page.goto(new URL(used).pathname);
  await expect(
    elsewhere.page.getByText(
      'Ask Sam for a new link. It’s under Your team, in the menu on Sam’s start screen.',
    ),
  ).toBeVisible();

  // Sam makes one from Your team.
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'Menu' }).click();
  await s.page.getByRole('button', { name: 'Your team' }).click();
  await s.page.getByRole('button', { name: 'Make a link for Maya' }).click();
  const link = (await s.page.locator('.invite-link-url').textContent()) ?? '';
  await elsewhere.page.goto(new URL(link).pathname);
  await elsewhere.page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(elsewhere.page.getByRole('heading', { level: 1 })).toHaveText('Your turn');
  // The same team and the same game, hint and all.
  expect(await game(elsewhere.page)).toEqual(before);
  await Promise.all([s.close(), m.close(), elsewhere.close()]);
});

test('signs the old phone out the moment its seat moves to a new one', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const n = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(m.page.locator('.turn')).toBeVisible();

  const fresh = await s.page.request.post('/api/team/invite');
  const { invite } = (await fresh.json()) as { invite: string };
  await n.page.goto(`/join/${invite}`);
  await n.page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(n.page.locator('.turn')).toBeVisible();

  const heading = { level: 1, name: 'Your game moved to another phone' } as const;
  await expect(m.page.getByRole('heading', heading)).toBeFocused();
  await expectNoAxeViolations(m.page);
  expect((await m.page.request.get('/api/team')).status()).toBe(401);
  // Sam's phone plays on.
  await expect(s.page.locator('.turn')).toBeVisible();
  await Promise.all([s.close(), m.close(), n.close()]);
});

test('tells a phone that was asleep when its seat moved', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const n = await phone(browser, info);
  // Asleep: the server's messages stop arriving, then the connection drops on waking.
  let asleep = false;
  const sockets: WebSocketRoute[] = [];
  await m.page.routeWebSocket(/\/api\/room/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((message) => {
      if (!asleep) ws.send(message);
    });
    server.onClose((code, reason) => {
      if (!asleep) void ws.close({ ...(code && { code }), ...(reason && { reason }) });
    });
    sockets.push(ws);
  });
  await pair(s.page, m.page);
  await expect(m.page.locator('.turn')).toBeVisible();

  asleep = true;
  const fresh = await s.page.request.post('/api/team/invite');
  const { invite } = (await fresh.json()) as { invite: string };
  await n.page.goto(`/join/${invite}`);
  await n.page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(n.page.locator('.turn')).toBeVisible();
  await expect(m.page.locator('.turn')).toBeVisible();

  asleep = false;
  await sockets.at(-1)?.close();
  await expect(
    m.page.getByRole('heading', { level: 1, name: 'Your game moved to another phone' }),
  ).toBeVisible({ timeout: 10_000 });
  await Promise.all([s.close(), m.close(), n.close()]);
});

test('reveals the words only when both players agree', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);

  // Maya asks from the menu; Sam turns it down, and the game goes on.
  await expect(m.page.getByRole('button', { name: /Reveal/ })).toHaveCount(0);
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Reveal the words' }).click();
  await m.page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(m.page.getByText('Waiting for Sam to agree to reveal the words.')).toBeVisible();
  // Escape closes the menu and puts focus back on its button; the ask stays.
  await m.page.keyboard.press('Escape');
  await expect(m.page.getByRole('button', { name: 'Menu' })).toBeFocused();
  await expect(m.page.getByRole('button', { name: 'Menu' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(
    s.page.getByText('Maya wants to reveal both words and end this game.'),
  ).toBeVisible();
  await expect(s.page.getByRole('status').filter({ hasText: 'wants' })).toHaveText(
    'Maya wants to reveal the words.',
  );
  await expectNoAxeViolations(s.page);
  await s.page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(m.page.getByRole('status').filter({ hasText: 'wants' })).toHaveText(
    'Sam wants to keep playing.',
  );
  // It's on screen too, for Maya only, until Maya does something else.
  const kept = m.page.locator('.notice', { hasText: 'Sam wants to keep playing.' });
  await expect(kept).toBeVisible();
  await expect(s.page.locator('.notice', { hasText: 'keep playing' })).toHaveCount(0);
  await expectNoAxeViolations(m.page);
  await m.page.keyboard.press('a');
  await expect(kept).toHaveCount(0);

  // Taking back your own ask isn't your partner turning it down.
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Reveal the words' }).click();
  await m.page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(s.page.getByText('Maya wants to reveal both words')).toBeVisible();
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(s.page.getByText('Maya wants to reveal both words')).toHaveCount(0);
  await expect(m.page.locator('.notice', { hasText: 'keep playing' })).toHaveCount(0);

  // Maya asks again; this time Sam agrees.
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await expectNoAxeViolations(m.page);
  await m.page.getByRole('button', { name: 'Reveal the words' }).click();
  await m.page.getByRole('button', { name: 'Ask', exact: true }).click();
  await s.page.getByRole('button', { name: 'Reveal', exact: true }).click();
  for (const p of [s.page, m.page]) {
    await expect(p.getByRole('heading', { level: 1, name: 'The words were…' })).toBeVisible();
    await expect(p.getByText(`Sam’s word: ${samWord.toUpperCase()}, not solved`)).toBeVisible();
    await expect(p.getByText(`Maya’s word: ${mayaWord.toUpperCase()}, not solved`)).toBeVisible();
    // No streak to show, but the game still counts, and there's still tomorrow.
    await expect(p.getByText('in a row')).toHaveCount(0);
    await expect(p.getByRole('region', { name: /go(es)? first tomorrow$/ })).toBeVisible();
    await p.getByRole('button', { name: 'All stats' }).click();
    await expect(stat(p, 'Played')).toHaveText('1');
    await expect(stat(p, 'Solved')).toHaveText('0%');
    await expect(stat(p, 'Streak')).toHaveText('0');
    await p.getByRole('button', { name: 'Back' }).click();
  }
  // Each phone says which mark is yours.
  await expect(s.page.getByText('You’re the purple dot, Maya is the blue diamond.')).toBeAttached();
  await expect(m.page.getByText('You’re the blue diamond, Sam is the purple dot.')).toBeAttached();
  await Promise.all([s.close(), m.close()]);
});

test('calls a partner already on the team straight into today’s game', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);

  // Sam copies a play link from the menu; it isn't a join link, so it moves nobody's seat.
  await copyInsteadOfShare(s.page);
  await s.page.reload();
  await s.page.getByRole('button', { name: 'Play with Maya' }).click();
  // The start screen has this menu too, so wait for the game's.
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await s.page.getByRole('button', { name: 'Menu' }).click();
  await s.page.getByRole('button', { name: 'Invite Maya to play' }).click();
  await expect(s.page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const link = await s.page.evaluate(() => (window as unknown as { copied: string }).copied);
  const path = new URL(link).pathname;
  expect(path).toMatch(/^\/play\/[\w-]+$/);

  // Maya opens it later: straight past the start screen into the game, with a clean address.
  await m.page.goto(path);
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await expect(m.page).toHaveURL(/\/$/);
  await Promise.all([s.close(), m.close()]);
});

test('stays on the start screen when a partner joins, and says they did', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await playedBefore(m.page);
  const link = await invite(s.page, 'Sam');
  await s.page.getByRole('button', { name: 'Back' }).click();
  await opened(s.page, '2 Down');
  await expect(s.page.getByRole('radio', { name: 'New partner' })).toBeChecked();

  await m.page.goto(new URL(link).pathname);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();

  await expect(s.page.getByRole('heading', { name: 'Maya goes first' })).toBeVisible();
  await expect(s.page.getByRole('radio', { name: 'Maya' })).toBeChecked();
  await expect(s.page.getByRole('heading', { level: 1, name: '2 Down' })).toBeVisible();
  await expectNoAxeViolations(s.page);

  // The game opens when Sam asks for it. After that, it isn't news.
  await s.page.getByRole('button', { name: /^(Play with Maya|See your game)$/ }).click();
  await opened(s.page, 'Maya’s turn');
  await s.page.getByRole('button', { name: 'Back' }).click();
  await opened(s.page, '2 Down');
  await expect(s.page.getByRole('heading', { name: 'Maya goes first' })).toBeVisible();
  await Promise.all([s.close(), m.close()]);
});

test('leaves you in Down to one when a partner joins', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await playedBefore(m.page);
  const link = await invite(s.page, 'Sam');
  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Play Down to one' }).click();
  await expect(
    s.page.getByRole('heading', { level: 1, name: /words are possible$/ }),
  ).toBeFocused();
  await s.page.keyboard.type('thr');

  await m.page.goto(new URL(link).pathname);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();

  // Sam hears about it, and the board and its letters are as they were.
  await expect(s.page.getByRole('status').filter({ hasText: 'Maya joined.' })).toBeAttached();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/words are possible$/);
  await s.page.keyboard.type('ead');
  await s.page.keyboard.press('Enter');
  const hints = s.page.getByRole('list', { name: 'Your hints' }).getByRole('listitem');
  await expect(hints).toHaveCount(1);

  await s.page.getByRole('button', { name: 'Back' }).click();
  await opened(s.page, '2 Down');
  await expect(s.page.getByRole('heading', { name: 'Maya goes first' })).toBeVisible();

  await Promise.all([s.close(), m.close()]);
});

test('drops the used link from your team when a partner joins', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await playedBefore(m.page);
  const link = await invite(s.page, 'Sam');
  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Menu' }).click();
  await s.page.getByRole('button', { name: /^Your teams?$/ }).click();
  await expect(s.page.locator('.invite-link-url')).toBeVisible();

  await m.page.goto(new URL(link).pathname);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();

  await expect(s.page.getByText('Maya').first()).toBeVisible();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/^Your teams?$/);
  await expect(s.page.locator('.invite-link-url')).toHaveCount(0);
  await Promise.all([s.close(), m.close()]);
});

test('drops the used link when a partner joins while the invite is on screen', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await playedBefore(m.page);
  const link = await invite(s.page, 'Sam');

  await m.page.goto(new URL(link).pathname);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);

  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Menu' }).click();
  await s.page.getByRole('button', { name: 'Your team' }).click();
  await expect(s.page.getByRole('button', { name: 'Make a link for Maya' })).toBeVisible();
  await expect(s.page.locator('.invite-link-url')).toHaveCount(0);
  await Promise.all([s.close(), m.close()]);
});

test('drops the used link once a partner’s new phone has taken it', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const next = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);

  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Menu' }).click();
  await s.page.getByRole('button', { name: 'Your team' }).click();
  await s.page.getByRole('button', { name: 'Make a link for Maya' }).click();
  const link = (await s.page.locator('.invite-link-url').textContent()) ?? '';

  await next.page.goto(new URL(link).pathname);
  await next.page.getByLabel('Your name').fill('Maya');
  await next.page.getByRole('button', { name: 'Join Sam' }).click();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/moved/i);

  // Back to the start screen and in again, as after sending the link.
  await s.page.getByRole('button', { name: 'Back' }).click();
  await s.page.getByRole('button', { name: 'Menu' }).click();
  await s.page.getByRole('button', { name: 'Your team' }).click();
  await expect(s.page.getByRole('button', { name: 'Make a link for Maya' })).toBeVisible();
  await expect(s.page.locator('.invite-link-url')).toHaveCount(0);
  await Promise.all([s.close(), m.close(), next.close()]);
});

test('asks for a new link, not the used one, when the partner leaves mid-game', async ({
  browser,
}, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  await playedBefore(m.page);
  await s.page.goto('/');
  const link = await inviteWithHint(s.page);
  await s.page.goto('/');
  await s.page.getByRole('button', { name: 'See your invite' }).click();
  await opened(s.page, 'Your hint is ready to send');

  await m.page.goto(`/join/${link}`);
  await m.page.getByLabel('Your name').fill('Maya');
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);

  // The invite has a Back of its own, so wait for the game to open.
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await m.page.getByRole('button', { name: 'Back' }).click();
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Your team' }).click();
  await m.page.getByRole('button', { name: 'Leave this team' }).click();
  await m.page.getByRole('button', { name: 'Leave', exact: true }).click();

  await expect(s.page.getByRole('heading', { level: 1 })).toHaveText('Invite your partner');
  await expect(s.page.getByRole('button', { name: 'Make a new link' })).toBeVisible();
  await expect(s.page.locator('.invite-link-url')).toHaveCount(0);
  await Promise.all([s.close(), m.close()]);
});

test('plays with someone new without losing the saved partner', async ({ browser }, info) => {
  const s = await phone(browser, info);
  const m = await phone(browser, info);
  const a = await phone(browser, info);
  await pair(s.page, m.page);
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);

  // Alex starts a team of their own and sends Maya the link.
  await a.page.goto('/');
  await a.page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await a.page.getByRole('button', { name: 'Just send a link' }).click();
  await opened(a.page, 'Start a game with a friend');
  await a.page.getByLabel('Your name').fill('Alex');
  await a.page.getByRole('button', { name: 'Start a team' }).click();
  const link = (await a.page.locator('.invite-link-url').textContent()) ?? '';

  // Joining Alex adds a team to Maya's phone; Sam stays. The phone's teams are held
  // back until the form is up: the name still fills in when they arrive.
  let sendTeams!: () => void;
  const held = new Promise<void>((resolve) => {
    sendTeams = resolve;
  });
  await m.page.route('**/api/teams', async (route) => {
    await held;
    await route.continue();
  });
  // As on a phone with no saved copy of its teams to fill the name in from meanwhile.
  await m.page.evaluate(() => {
    localStorage.removeItem('2down:home');
  });
  await m.page.goto(new URL(link).pathname);
  await expect(m.page.getByRole('heading', { level: 1, name: 'Alex invited you' })).toBeFocused();
  await expect(m.page.getByLabel('Your name')).toHaveValue('');
  sendTeams();
  // Maya's name is known here, so there's nothing left to fill in.
  await expect(m.page.getByLabel('Your name')).toHaveCount(0);
  await m.page.getByRole('button', { name: 'Play with Alex' }).click();
  for (const p of [m.page, a.page]) {
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  }

  // Back at the start: Sam, the saved partner, is picked; Alex is a chip away.
  await m.page.goto('/');
  const playingWith = m.page.getByRole('group', { name: 'Playing with' });
  await expect(playingWith.getByRole('radio', { name: 'Sam' })).toBeChecked();
  await expect(playingWith.getByRole('radio', { name: 'Alex' })).not.toBeChecked();
  await expect(m.page.getByRole('button', { name: 'Play with Sam' })).toBeVisible();
  await expectNoAxeViolations(m.page);
  await m.page.getByRole('button', { name: 'Menu' }).click();
  await m.page.getByRole('button', { name: 'Your teams' }).click();
  await expect(
    m.page.getByRole('heading', { level: 2, name: 'With Sam (saved partner)' }),
  ).toBeVisible();
  await expect(m.page.getByRole('heading', { level: 2, name: 'With Alex' })).toBeVisible();
  await expectNoAxeViolations(m.page);
  await m.page.getByRole('button', { name: 'Back' }).click();

  // Each opens its own game: Sam's phone sees Maya arrive in theirs.
  await m.page.getByRole('button', { name: 'Play with Sam' }).click();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await expect(m.page.getByRole('region', { name: /Sam/ }).first()).toBeVisible();
  await m.page.goto('/');
  await m.page
    .getByRole('group', { name: 'Playing with' })
    .getByRole('radio', { name: 'Alex' })
    .check();
  await m.page.getByRole('button', { name: 'Play with Alex' }).click();
  await expect(m.page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  await expect(m.page.getByRole('region', { name: /Alex/ }).first()).toBeVisible();

  // Starting yet another team comes from the start screen, with Maya's name filled in.
  await m.page.goto('/');
  await m.page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(m.page.getByRole('heading', { level: 1, name: 'Start with a hint' })).toBeFocused();
  await m.page.getByRole('button', { name: 'Just send a link' }).click();
  await expect(
    m.page.getByRole('heading', { level: 1, name: 'Play with someone new' }),
  ).toBeFocused();
  await expect(m.page.getByLabel('Your name')).toHaveValue('Maya');
  await Promise.all([s.close(), m.close(), a.close()]);
});
