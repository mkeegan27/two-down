import { signal } from '@preact/signals';
import { fetchPlayedWords } from '../../lib/api';

/** The daily's past words, oldest first. Null until they arrive, or if they can't. */
export const played = signal<readonly string[] | null>(null);
export const unreachable = signal(false);

let asking: Promise<void> | null = null;

/** Asks for them, unless they're here or on their way. */
export function loadPlayed(): Promise<void> {
  if (played.value) return Promise.resolve();
  asking ??= ask().finally(() => (asking = null));
  return asking;
}

async function ask(): Promise<void> {
  unreachable.value = false;
  try {
    played.value = await fetchPlayedWords();
  } catch {
    unreachable.value = true;
  }
}
