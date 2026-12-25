import { describe, expect, it } from 'vitest';
import { handle, puzzleOn } from './api';

const NOW = new Date('2026-12-20T15:00:00Z');
const get = (path: string, init?: RequestInit) =>
  handle(new Request(`https://two-down.test${path}`, init), NOW);

describe('worker', () => {
  it('reports health', async () => {
    const res = get('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers unknown API routes with a JSON 404', () => {
    const res = get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('only answers GET on game routes', () => {
    expect(get('/api/words?w=stove', { method: 'POST' }).status).toBe(405);
  });
});

describe('GET /api/puzzle/:date', () => {
  it("serves the date's puzzle, kept out of shared caches", async () => {
    const res = get('/api/puzzle/2026-12-20');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = await res.json<{ date: string; words: { word: string; decoys: string }[] }>();
    expect(body.date).toBe('2026-12-20');
    expect(body.words).toHaveLength(2);
    for (const { word, decoys } of body.words) {
      // A Sunday: the 8-letter day.
      expect(word).toMatch(/^[a-z]{8}$/);
      expect(decoys).toMatch(/^[a-z]{4}$/);
    }
  });

  it('serves yesterday and tomorrow too, which are today in some time zone', () => {
    expect(get('/api/puzzle/2026-12-19').status).toBe(200);
    expect(get('/api/puzzle/2026-12-21').status).toBe(200);
  });

  it('refuses any other date, so the schedule cannot be read ahead', () => {
    expect(get('/api/puzzle/2026-12-22').status).toBe(403);
    expect(get('/api/puzzle/2026-12-18').status).toBe(403);
  });

  it('refuses things that are not dates', () => {
    expect(get('/api/puzzle/today').status).toBe(400);
  });
});

describe('GET /api/played', () => {
  const ask = async (now: string) => {
    const res = handle(new Request('https://2down.example/api/played'), new Date(now));
    const { words } = await res.json<{ words: string[] }>();
    return words;
  };

  it('holds a day’s words back until 3 full days after it, everywhere', async () => {
    expect(await ask('2026-12-21T23:59:59Z')).toEqual([]);
    const first = puzzleOn('2026-12-18')?.words.map((w) => w.word);
    expect(await ask('2026-12-22T00:00:00Z')).toEqual(first);
  });

  it('only grows at the end, so each word keeps its number', async () => {
    const before = await ask('2026-12-24T12:00:00Z');
    const after = await ask('2026-12-25T12:00:00Z');
    expect(before).toHaveLength(6);
    expect(after.slice(0, 6)).toEqual(before);
  });
});

describe('GET /api/words', () => {
  it('says which words are in the play dictionary', async () => {
    const res = get('/api/words?w=stove,hold,stovx');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ words: { stove: true, hold: true, stovx: false } });
  });

  it('refuses malformed or oversized checks', () => {
    expect(get('/api/words').status).toBe(400);
    expect(get('/api/words?w=Stove').status).toBe(400);
    expect(get('/api/words?w=sto%20ve').status).toBe(400);
    const many = Array.from({ length: 17 }, (_, i) => 'a'.repeat(i + 1)).join(',');
    expect(get(`/api/words?w=${many}`).status).toBe(400);
  });
});
