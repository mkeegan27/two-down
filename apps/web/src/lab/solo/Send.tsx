import { useState } from 'preact/hooks';
import { announce } from '../../store';
import { hintsAddress } from './rules';

/** Sends a word's hints to a friend, who guesses the word from them. */
export function Send({ id, hints }: { id: string; hints: readonly string[] }) {
  const [copied, setCopied] = useState(false);

  async function send() {
    const url = location.origin + hintsAddress(id, hints);
    const text = `${hints.length === 1 ? 'One hint' : `${hints.length} hints`}, one word. Can you get it?`;
    try {
      if (typeof navigator.share === 'function') await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopied(true);
        announce('Copied. Paste it to a friend.');
      }
    } catch {
      // They closed the share sheet.
    }
  }

  return (
    <button type="button" class="button button--big" onClick={() => void send()}>
      {copied ? 'Copied' : 'Send your hints to a friend'}
    </button>
  );
}
