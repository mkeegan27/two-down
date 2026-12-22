import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Only ever for local and CI test runs; the live site's token is a deploy secret. */
export const PRACTICE_ADMIN_TOKEN = 'e2e-practice-admin';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // iPhone is the main target; Android Chrome is the other half of most couples.
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
  // The real Worker, locally: the built app as static files, with its headers, plus the API.
  // The admin token lets the practice tests make practice keys.
  // Rate limits are off because every phone here shares one address.
  webServer: {
    command: `pnpm build && pnpm --filter @two-down/server exec wrangler dev --port ${PORT} --var PRACTICE_ADMIN_TOKEN:${PRACTICE_ADMIN_TOKEN} --var RATE_LIMITS:off`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
  },
});
