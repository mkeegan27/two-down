import { expect, test, type Browser } from '@playwright/test';
import type { TeamInfo } from '@two-down/game';
import { knowsTurns, shortHint } from './sample';

/**
 * The rate limits as they're set on the live site. The other tests turn them
 * off, because every phone here shares one address, so these run against a
 * server of their own (see playwright.config.ts). A pair at home shares one
 * address too.
 */

async function phone(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await knowsTurns(page);
  return { page, close: () => context.close() };
}

test('typing never uses up the moves a pair can make', async ({ browser }) => {
  const s = await phone(browser);
  const m = await phone(browser);
  let typed = 0;
  for (const { page } of [s, m]) {
    page.on('websocket', (ws) => {
      ws.on('framesent', ({ payload }) => {
        if (String(payload).includes('"spelling"')) typed += 1;
      });
    });
  }
  const started = await s.page.request.post('/api/team', {
    data: { name: 'Sam', timeZone: 'UTC' },
  });
  const team = (await started.json()) as TeamInfo;
  await m.page.request.post('/api/join', { data: { code: team.invite, name: 'Maya' } });
  for (const { page } of [s, m]) {
    await page.goto(`/play/${team.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/turn$/);
  }
  const samFirst = (await s.page.getByRole('heading', { level: 1 }).textContent()) === 'Your turn';
  const [first, second] = samFirst ? [s.page, m.page] : [m.page, s.page];
  const blocks = second.locator('.word-row--coming .tile');

  // More letters down and back up than a minute's worth of moves, taken back each time.
  const hint = await shortHint(first);
  for (let i = 0; i < 12; i++) {
    await first.keyboard.type(hint);
    for (let left = hint.length; left > 0; left--) await first.keyboard.press('Backspace');
  }
  expect(typed).toBeGreaterThan(60);

  // The partner still sees each letter, and the move still goes through.
  await first.keyboard.type(hint);
  await expect(blocks).toHaveCount(hint.length);
  await first.keyboard.press('Enter');
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Your turn');
  await expect(first.getByRole('alert')).toHaveCount(0);
  await Promise.all([s.close(), m.close()]);
});

test('stops guesses at a Home Screen code, even the right one, after ten wrong', async ({
  browser,
}) => {
  const safari = await phone(browser);
  await safari.page.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  const made = await safari.page.request.post('/api/teams/code');
  const { code } = (await made.json()) as { code: string };
  const wrong = code === 'BBBBBB' ? 'CCCCCC' : 'BBBBBB';

  // Someone else's phone, at an address of its own.
  const stranger = await phone(browser);
  const guess = (code: string, address = '203.0.113.7') =>
    stranger.page.request.post('/api/teams/bring', {
      data: { code },
      headers: { 'cf-connecting-ip': address },
    });
  for (let i = 0; i < 10; i++) expect((await guess(wrong)).status()).toBe(404);
  const stopped = await guess(code);
  expect(stopped.status()).toBe(429);
  // The count of wrong codes, not the one of requests.
  expect(await stopped.json()).toEqual({ error: 'Too many tries. Wait a few minutes.' });

  // Nobody else has to wait, and the code still works.
  expect((await guess(code, '203.0.113.8')).status()).toBe(200);
  await Promise.all([safari.close(), stranger.close()]);
});

test('has the limits on', async ({ request }) => {
  // Without this, the tests above could pass with every limit off.
  const ask = () => request.get('/api/teams', { headers: { 'cf-connecting-ip': '203.0.113.9' } });
  const answers = await Promise.all(Array.from({ length: 70 }, ask));
  expect(answers.map((a) => a.status())).toContain(429);
});
