/**
 * The two calls the one-phone game makes. The schedule and the play
 * dictionary live in the Worker, never in the static site.
 */

import { setLexicon, type IsoDate, type Lexicon, type Puzzle } from '@two-down/game';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(path, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new ApiError(`${path} answered ${res.status}`, res.status);
  return res.json();
}

/** The day's puzzle: both words and their decoys. */
export async function fetchPuzzle(date: IsoDate): Promise<Puzzle> {
  const body = (await getJson(`/api/puzzle/${date}`)) as { words: Puzzle['words'] };
  return { words: body.words };
}

/** A lexicon that knows exactly which of `words` are real. */
export async function checkWords(words: readonly string[]): Promise<Lexicon> {
  const unique = [...new Set(words)].sort();
  const body = (await getJson(`/api/words?w=${unique.join(',')}`)) as {
    words: Record<string, boolean>;
  };
  return setLexicon(Object.keys(body.words).filter((w) => body.words[w]));
}
