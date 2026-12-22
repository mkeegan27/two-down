import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import e2e from '../playwright.config';

/** Where Claude's cloud machine keeps its browser; everywhere else uses Playwright's own. */
const CLOUD_CHROMIUM = '/opt/pw-browsers/chromium';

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
        browserName: 'chromium',
        trace: 'off',
        launchOptions: existsSync(CLOUD_CHROMIUM) ? { executablePath: CLOUD_CHROMIUM } : {},
      },
    },
  ],
});
