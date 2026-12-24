import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** A second server, with the live site's rate limits on. */
const LIMITED_PORT = 4174;
/** Only ever for local and CI test runs; the live site's token is a deploy secret. */
export const PRACTICE_ADMIN_TOKEN = 'e2e-practice-admin';

const LIMITS = 'limits.spec.ts';
const wrangler = 'pnpm --filter @two-down/server exec wrangler dev';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // iPhone is the main target, and many pairs have one phone of each kind.
  projects: [
    { name: 'iphone', testIgnore: LIMITS, use: { ...devices['iPhone 15'] } },
    { name: 'android', testIgnore: LIMITS, use: { ...devices['Pixel 7'] } },
    // The limits are all the server's, so one kind of phone is enough.
    {
      name: 'limits',
      testMatch: LIMITS,
      use: { ...devices['Pixel 7'], baseURL: `http://localhost:${LIMITED_PORT}` },
    },
  ],
  // The real Worker, locally: the built app as static files, with its headers, plus the API.
  // The admin token lets the practice tests make practice keys.
  // Rate limits are off because every phone here shares one address. The second server, started
  // once the first has built the app, has them on, and forgets everything when it stops.
  webServer: [
    {
      command: `pnpm build && ${wrangler} --port ${PORT} --var PRACTICE_ADMIN_TOKEN:${PRACTICE_ADMIN_TOKEN} --var RATE_LIMITS:off`,
      port: PORT,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `${wrangler} --port ${LIMITED_PORT} --persist-to "$(mktemp -d)"`,
      port: LIMITED_PORT,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
