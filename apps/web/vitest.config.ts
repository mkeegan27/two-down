import { defineConfig } from 'vitest/config';

// Unit tests for the app's plain logic. The Playwright specs in e2e/ run separately.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'] },
});
