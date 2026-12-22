import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  // PROTOTYPE: /slide is a page of its own, so none of it is in the game.
  build: { rolldownOptions: { input: ['index.html', 'slide.html'] } },
  server: {
    // During development, API calls and the game room socket go to `wrangler dev` on its default port.
    proxy: { '/api': { target: 'http://localhost:8787', ws: true } },
  },
});
