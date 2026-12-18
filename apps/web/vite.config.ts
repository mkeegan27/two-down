import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  server: {
    // During development, API calls go to `wrangler dev` on its default port.
    proxy: { '/api': 'http://localhost:8787' },
  },
});
