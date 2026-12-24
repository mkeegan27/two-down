import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

/** What a chat shows for an invite with a hint in it, in place of the home page's card. */
const HINT_CARD = {
  'og:title': 'A hint is waiting for you',
  'og:description': 'Your turn in 2 Down, a daily word puzzle for two.',
  'og:image': 'https://2down.mikekeegan.com/hint-preview.png',
  'og:image:alt': 'Four blank letter tiles on a rack, the first one numbered 2.',
};

/**
 * Builds hint.html: the same app as index.html, with its own link preview.
 * Chats read the preview from the page's HTML without running the app, so it
 * has to be a page of its own. The card is the same for every invite, and
 * says nothing about who sent it or what the hint is.
 */
function hintPage(): Plugin {
  return {
    name: 'hint-page',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') throw new Error('No index.html to make hint.html from');
      let html = String(index.source);
      for (const [property, content] of Object.entries(HINT_CARD)) {
        const tag = new RegExp(`(<meta\\s+property="${property}"\\s+content=")[^"]*`);
        if (!tag.test(html)) throw new Error(`No ${property} in index.html`);
        html = html.replace(tag, `$1${content}`);
      }
      this.emitFile({ type: 'asset', fileName: 'hint.html', source: html });
    },
  };
}

export default defineConfig({
  plugins: [preact(), hintPage()],
  server: {
    // During development, API calls and the game room socket go to `wrangler dev` on its default port.
    proxy: { '/api': { target: 'http://localhost:8787', ws: true } },
  },
});
