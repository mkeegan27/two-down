import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';

/** Imports .txt files as strings, as Wrangler does for the Worker. */
const textModules: Plugin = {
  name: 'text-modules',
  enforce: 'pre',
  load(id) {
    if (!id.endsWith('.txt')) return null;
    return `export default ${JSON.stringify(readFileSync(id, 'utf8'))};`;
  },
};

// One test run for the whole repo. Each workspace owns its tests next to its code.
export default defineConfig({
  test: {
    projects: [
      'packages/*',
      { plugins: [textModules], test: { name: '@two-down/server', root: 'apps/server' } },
      'apps/web',
      'tools/*',
    ],
  },
});
