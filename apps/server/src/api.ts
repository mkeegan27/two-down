/**
 * The Worker's stateless routes: health, a day's puzzle for the one-phone
 * game, words the daily has had, and word checks. The schedule and the play dictionary never ship in
 * the static site, so the one-phone game asks for them here.
 *
 * Two-phone play goes through `live.ts` and the Durable Objects instead.
 */
import {
  addDays,
  puzzleFor,
  sortedLexicon,
  type DailyPuzzle,
  type IsoDate,
  type PuzzleList,
} from '@two-down/game';
import type { PuzzleKey } from './words.ts';
import dictionary from '../../../data/dictionary.txt';
// Samples, except in the live site's deploy, which swaps the real puzzles in (see tools/wordbank).
import puzzleData from '../../../data/puzzles.json';

type Words = Pick<DailyPuzzle, 'words'>;
const puzzles = puzzleData as unknown as PuzzleList & {
  practice: { puzzles: Words[] };
  extra: { puzzles: Words[] };
};

/** The scheduled puzzle for `date`, if there is one. */
export function puzzleOn(date: IsoDate): DailyPuzzle | undefined {
  return puzzleFor(puzzles, date);
}

/** How many puzzles the practice pool holds. */
export const PRACTICE_COUNT = puzzles.practice.puzzles.length;

/** Practice puzzle `index`'s two words, from the pool the schedule never uses. */
export function practicePuzzle(index: number): Words | undefined {
  return puzzles.practice.puzzles[index];
}

/** How many extra games there are to play. None until the puzzle file has been rebuilt with them. */
export const EXTRA_COUNT = puzzles.extra.puzzles.length;

/** Extra game puzzle `index`'s two words. */
export function extraPuzzle(index: number): Words | undefined {
  return puzzles.extra.puzzles[index];
}

/** The two words behind a key, wherever they're kept (see words.ts). */
export function puzzleFrom(key: PuzzleKey): Words | undefined {
  const [kind, which = ''] = key.split(':');
  return kind === 'day' ? puzzleOn(which) : extraPuzzle(Number(which));
}

/** The play dictionary, searched in place. */
export const lexicon = sortedLexicon(dictionary);

/** The most words one check may ask about: a hint's main word plus one per tile. */
const MAX_WORDS_PER_CHECK = 16;
/** Longer than any hint a 12-tile hand can spell. */
const WORD = /^[a-z]{1,15}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);
export const notFound = () => json({ error: 'Not found' }, { status: 404 });

export function handle(request: Request, now: Date = new Date()): Response {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname === '/api/health') {
    return json({ ok: true });
  }

  if (request.method !== 'GET') {
    return json({ error: 'Method not allowed' }, { status: 405, headers: { allow: 'GET' } });
  }

  const puzzleDate = /^\/api\/puzzle\/([^/]+)$/.exec(pathname)?.[1];
  if (puzzleDate !== undefined) return puzzle(puzzleDate, now);

  if (pathname === '/api/played') {
    const words = playedWords(now);
    return json({ words }, { headers: { 'cache-control': 'private, max-age=3600' } });
  }

  if (pathname === '/api/words') return checkWords(url.searchParams.get('w') ?? '');

  return notFound();
}

/**
 * A day's puzzle, both words and their decoys, for passing one phone between
 * two players. Only the dates that are today somewhere on Earth are served,
 * so the schedule can't be read ahead.
 */
function puzzle(date: string, now: Date): Response {
  if (!DATE.test(date)) return json({ error: 'Not a date' }, { status: 400 });
  const utcToday = now.toISOString().slice(0, 10);
  const todaySomewhere = [addDays(utcToday, -1), utcToday, addDays(utcToday, 1)];
  if (!todaySomewhere.includes(date)) {
    return json({ error: 'Not today' }, { status: 403 });
  }
  const found = puzzleOn(date);
  if (!found) return notFound();
  return json(
    { date: found.date, words: found.words },
    // It holds both answers: keep it out of shared caches.
    { headers: { 'cache-control': 'private, no-store' } },
  );
}

/** How many days after a puzzle's date its words can turn up elsewhere. Always 3 full days, in any time zone. */
const PLAYED_AFTER_DAYS = 4;

/**
 * The daily's past words, oldest first, for the lab's solo game. The list only
 * ever grows at the end.
 */
export function playedWords(now: Date): string[] {
  const last = addDays(now.toISOString().slice(0, 10), -PLAYED_AFTER_DAYS);
  const words: string[] = [];
  for (let date = puzzles.schedule.start; date <= last; date = addDays(date, 1)) {
    for (const { word } of puzzleOn(date)?.words ?? []) words.push(word);
  }
  return words;
}

/**
 * Which of a comma-separated list of words are in the play dictionary:
 * `/api/words?w=stove,hold` answers `{ "words": { "stove": true, "hold": true } }`.
 */
function checkWords(list: string): Response {
  const words = [...new Set(list.split(','))];
  if (words.length > MAX_WORDS_PER_CHECK || !words.every((w) => WORD.test(w))) {
    return json({ error: 'Send up to 16 lowercase words, comma-separated' }, { status: 400 });
  }
  const result = Object.fromEntries(words.map((w) => [w, lexicon.isWord(w)]));
  return json(
    { words: result },
    // The dictionary only changes with a deploy, so a day's caching is safe.
    { headers: { 'cache-control': 'public, max-age=86400' } },
  );
}
