import { defineConfig } from 'vitest/config';

// One test run for the whole repo. Each workspace owns its tests next to its code.
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/server', 'tools/*'],
  },
});
