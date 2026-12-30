import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type FrameLocator, type Page } from '@playwright/test';
import { settle } from './sample';

/** Games for two in the lab, played through the slot any of them plugs into. */

const LAB = '/lab/same-letter';
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations).toEqual([]);
}

const letters = (phone: Page | FrameLocator) =>
  phone.getByRole('group', { name: 'Letters' }).getByRole('button');
const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

/** Sam and Maya, on a phone each, already a team. */
async function pair(browser: Browser) {
  const sam = await (await browser.newContext()).newPage();
  const maya = await (await browser.newContext()).newPage();
  const started = await sam.request.post('/api/team', { data: { name: 'Sam', timeZone: 'UTC' } });
  const { id, invite } = (await started.json()) as { id: string; invite: string };
  const joined = await maya.request.post('/api/join', { data: { code: invite, name: 'Maya' } });
  expect(joined.ok()).toBe(true);
  return { sam, maya, id };
}

test('a pair plays with the team they already have', async ({ browser }) => {
  const { sam, maya, id } = await pair(browser);
  await sam.goto(LAB);
  await expect(title(sam, 'Same letter')).toBeFocused();
  await expectNoAxeViolations(sam);
  await sam.getByRole('button', { name: 'Play with Maya' }).click();
  await expect(sam).toHaveURL(`${LAB}/${id}`);
  await expect(sam.getByText('Maya isn’t looking')).toBeVisible();

  // The link Sam would send.
  await maya.goto(`${LAB}/${id}`);
  await expect(sam.getByText('Maya is here')).toBeVisible();
  await expect(maya.getByText('Sam is here')).toBeVisible();

  await letters(sam).nth(0).click();
  await expect(sam.getByText(/^You picked [A-Z]\. Waiting for Maya\.$/)).toBeVisible();
  await expect(maya.getByText('Sam has picked. Your turn.')).toBeVisible();
  await letters(maya).nth(1).click();
  await expect(sam.getByRole('list', { name: 'Rounds so far' }).getByRole('listitem')).toHaveCount(
    1,
  );
  await expectNoAxeViolations(sam);

  // It's still there after a reload, and ends when they match.
  await maya.reload();
  await letters(maya).nth(2).click();
  await letters(sam).nth(2).click();
  await expect(sam.getByText(/^You both picked [A-Z]!$/)).toBeVisible();
  await expect(maya.getByText(/^You both picked [A-Z]!$/)).toBeVisible();

  await maya.getByRole('button', { name: 'New game' }).click();
  await expect(sam.getByText('Pick the letter you think Maya will pick.')).toBeVisible();

  // Each Back is one step, to who to play with and then the list.
  await sam.getByRole('button', { name: 'Back' }).click();
  await expect(sam.getByRole('button', { name: 'Play with Maya' })).toBeVisible();
  await expect(maya.getByText('Sam isn’t looking')).toBeVisible();
  await sam.getByRole('button', { name: 'Back' }).click();
  await expect(title(sam, 'Lab')).toBeFocused();
  await sam.context().close();
  await maya.context().close();
});

test('one person plays both sides', async ({ page }) => {
  await page.goto(LAB);
  await expect(page.getByText('start a game of 2 Down with them first')).toBeVisible();
  await page.getByRole('button', { name: 'Play both sides' }).click();
  await expect(title(page, 'Same letter, both sides')).toBeFocused();
  const left = page.frameLocator('iframe[title="Left player’s phone"]');
  const right = page.frameLocator('iframe[title="Right player’s phone"]');
  await expect(left.getByText('Right is here')).toBeVisible();

  await letters(left).nth(4).click();
  await expect(right.getByText('Left has picked. Your turn.')).toBeVisible();
  await letters(right).nth(4).click();
  await expect(left.getByText(/^You both picked [A-Z]!$/)).toBeVisible();
  await expect(right.getByText(/^You both picked [A-Z]!$/)).toBeVisible();
  await right.getByRole('button', { name: 'New game' }).click();
  await expect(left.getByText('Pick the letter you think Right will pick.')).toBeVisible();
  await expectNoAxeViolations(page);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('addresses that lead nowhere say so', async ({ page }) => {
  await page.goto(`${LAB}/notateamonthisphone1234`);
  await expect(title(page, 'This game isn’t on this phone')).toBeFocused();
  await page.getByRole('button', { name: 'Pick who to play with' }).click();
  await expect(title(page, 'Same letter')).toBeFocused();
  // One of the two phones, without the page around it.
  await page.goto(`${LAB}/left`);
  await expect(title(page, 'This link doesn’t work')).toBeFocused();
});
