import { expect, test, type Page } from '@playwright/test';
import { startSample, startTurn, WIN } from './sample';

interface Heard {
  /** Each sound started, as the pitch it's at. A note is three: itself, then two overtones. */
  pitches: number[];
  /** How many times the page has asked the browser for sound. */
  contexts: number;
}

/** Listens in on what the page plays. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const heard: Heard = { pitches: [], contexts: 0 };
    Object.assign(window, { heard });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on each one below
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, when?: number) {
      heard.pitches.push(this.frequency.value);
      start.call(this, when);
    };
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        heard.contexts += 1;
      }
      // Slow to wake on every browser, as it is on an iPhone.
      woken = false;
      override get state() {
        return this.woken ? super.state : 'suspended';
      }
      override async resume() {
        await new Promise((resolve) => setTimeout(resolve, 150));
        this.woken = true;
        await super.resume();
      }
    };
  });
}

const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: Heard }).heard);

/** The notes played since the page opened, as MIDI numbers. */
async function notes(page: Page): Promise<number[]> {
  const { pitches } = await heard(page);
  return pitches
    .filter((_, i) => i % 3 === 0)
    .map((hz) => Math.round(69 + 12 * Math.log2(hz / 440)));
}

async function play(page: Page, player: string, word: string, guess = false) {
  await startTurn(page, player);
  if (guess) await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

const solved = (page: Page) => page.getByRole('heading', { name: 'Solved together' });

const DOLPHIN = [84, 69, 84, 72, 74, 79, 86];
const HARVEST = [74, 79, 74, 86, 81, 76, 72];

test('stays silent until sound is turned on', async ({ page }) => {
  await listen(page);
  await startSample(page);
  await play(page, 'Sam', 'hare');
  await play(page, 'Maya', 'hold');
  await play(page, 'Sam', 'dolphin', true);
  await play(page, 'Maya', 'harvest', true);
  await expect(solved(page)).toBeVisible(WIN);
  expect(await heard(page)).toEqual({ pitches: [], contexts: 0 });
});

test('plays a letter’s note as it finds its spot, and both words at the win', async ({ page }) => {
  await listen(page);
  await startSample(page);
  await startTurn(page, 'Sam');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('radio', { name: 'Off' })).toBeChecked();
  await page.getByRole('radio', { name: 'On' }).check();
  // Turning it on plays a few notes, so it's clear what it does.
  await expect.poll(() => notes(page)).toHaveLength(4);
  await page.keyboard.press('Escape');
  await page.keyboard.type('hare');
  await page.getByRole('button', { name: 'Play HARE' }).click();
  await expect(page.getByRole('heading', { name: 'Pass the phone to Maya' })).toBeVisible();
  // The choice is kept after a reload, and the first press gets sound ready again.
  await page.reload();
  await page.getByRole('button', { name: 'Continue on one phone' }).click();
  await startTurn(page, 'Maya');
  // H, A and R are in their spots. E isn't, and says nothing.
  await expect.poll(() => notes(page)).toEqual(HARVEST.slice(0, 3));
  await page.keyboard.type('hold');
  await page.keyboard.press('Enter');
  await play(page, 'Sam', 'dolphin', true);
  await startTurn(page, 'Maya');
  const before = (await notes(page)).length;
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type('harvest');
  await page.keyboard.press('Enter');
  await expect(solved(page)).toBeVisible(WIN);
  expect((await notes(page)).slice(before, before + 14)).toEqual([...DOLPHIN, ...HARVEST]);
});

test('plays the tune over the results with Reduce Motion on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('2down:sound', 'on');
  });
  await listen(page);
  await startSample(page);
  await play(page, 'Sam', 'hare');
  await play(page, 'Maya', 'harvest', true);
  await play(page, 'Sam', 'dolphin', true);
  await expect(solved(page)).toBeVisible();
  expect((await notes(page)).slice(3, 17)).toEqual([...DOLPHIN, ...HARVEST]);
});
