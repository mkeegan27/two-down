import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import e2e from '../playwright.config';

/** Chromium's path on cloud dev machines that come with it; everywhere else uses Playwright's own. */
const CLOUD_CHROMIUM = '/opt/pw-browsers/chromium';

/** `SIZE=382x580` pictures a page of that size, such as a folded iPhone Duo's. */
const [width = 0, height = 0] = (process.env.SIZE ?? '').split('x').map(Number);

/** `pnpm shots`: screenshots of the sample game, on an iPhone-sized Chromium. Not a test run. */
export default defineConfig({
  ...e2e,
  testDir: '.',
  testMatch: 'shots.ts',
  outputDir: '../test-results',
  reporter: 'line',
  projects: [
    {
      name: 'shots',
      use: {
        ...devices['iPhone 15'],
        ...(width && height ? { viewport: { width, height } } : {}),
        browserName: 'chromium',
        trace: 'off',
        launchOptions: existsSync(CLOUD_CHROMIUM) ? { executablePath: CLOUD_CHROMIUM } : {},
      },
    },
  ],
});
