/**
 * The 2 Down Worker. Static files are served by Cloudflare before this runs;
 * only /api/* requests arrive here.
 *
 * For the one-phone game (milestone 3) the Worker hands out a day's puzzle and
 * checks words, since the schedule and the play dictionary never ship in the
 * static site. Milestone 4 replaces the puzzle route with pairing and the
 * GameRoom Durable Object, which referees each game and never sends a phone
 * its own word.
 */
import { addDays, sortedLexicon, type IsoDate, type PuzzleWord } from '@two-down/game';
import dictionary from '../../../data/dictionary.txt';
import schedule from '../../../data/schedule.json';

interface ScheduledPuzzle {
  date: IsoDate;
  words: PuzzleWord[];
}

const puzzles = new Map<IsoDate, ScheduledPuzzle>(
  (schedule.puzzles as ScheduledPuzzle[]).map((p) => [p.date, p]),
);
const lexicon = sortedLexicon(dictionary);

/** The most words one check may ask about: a hint's main word plus one per tile. */
const MAX_WORDS_PER_CHECK = 16;
/** Longer than any word the 11-square board can hold. */
const WORD = /^[a-z]{1,15}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);
const notFound = () => json({ error: 'Not found' }, { status: 404 });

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
  const found = puzzles.get(date);
  if (!found) return notFound();
  return json(
    { date: found.date, words: found.words },
    // It holds both answers: keep it out of shared caches.
    { headers: { 'cache-control': 'private, no-store' } },
  );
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

export default {
  fetch: (request) => handle(request),
} satisfies ExportedHandler;
