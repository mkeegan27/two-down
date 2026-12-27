import { BOT_NAMES } from '../lib/bot';

/**
 * The bot's name, drawn: a little robot where "Bot" would be, so it can't be
 * taken for a person. It takes the color of the text around it, and a screen
 * reader still hears "Bot": the drawing's title is its text, so "Bot’s turn" is
 * still read as that. Sentences about it use the word.
 */
export function Robot() {
  return (
    <svg class="robot" role="img" viewBox="0 0 24 24" fill="currentColor">
      <title>{BOT_NAMES[2]}</title>
      <circle cx="12" cy="3" r="2.25" />
      <path d="M11 3h2v5h-2z" />
      <rect x="0.5" y="11.5" width="2.5" height="6" rx="1" />
      <rect x="21" y="11.5" width="2.5" height="6" rx="1" />
      {/* The eyes and mouth are cut out, so whatever's behind shows through. */}
      <path
        fill-rule="evenodd"
        d="M8 7h8a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4ZM8.75 10.5a2 2 0 1 0 0 4 2 2 0 1 0 0-4Zm6.5 0a2 2 0 1 0 0 4 2 2 0 1 0 0-4ZM8.5 17h7v2h-7Z"
      />
    </svg>
  );
}
