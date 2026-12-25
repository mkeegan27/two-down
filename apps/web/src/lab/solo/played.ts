import { signal } from '@preact/signals';
import { fetchPlayedWords } from '../../lib/api';

/** The daily's past words, oldest first. Null until they arrive, or if they can't. */
export const played = signal<readonly string[] | null>(null);
export const unreachable = signal(false);

let asking = false;

/** Asks for them, unless they're here or on their way. */
export async function loadPlayed(): Promise<void> {
  if (played.value || asking) return;
  asking = true;
  unreachable.value = false;
  try {
    played.value = await fetchPlayedWords();
  } catch {
    unreachable.value = true;
  }
  asking = false;
}
