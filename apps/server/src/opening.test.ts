import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerView } from '@two-down/game';
import { MAX_SEATS } from '@two-down/pair/server';
import { lexicon, puzzleFrom } from './api';
import { answerHint, handleOnePhone, handleOpening, openingOf, openWithHint } from './opening';
import { begun, judge } from './referee';
import { FakeResponse } from './testing/cloudflare';
import { World } from './testing/players';
import { dayKey, ownKey, type PuzzleKey } from './words';

const DAY = '2026-12-19';
const WORDS = ownKey(0);

let world: World;
let cookie = '';

beforeEach(() => {
  vi.stubGlobal('Response', FakeResponse);
  world = new World();
  cookie = '';
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Asks as one phone, which keeps the cookie it's given. */
async function get(query = '', held = cookie) {
  const request = new Request(`https://two-down.test/api/opening${query}`, {
    headers: { cookie: held },
  });
  const res = await handleOpening(request, world.env);
  cookie = res?.headers.get('set-cookie')?.split(';')[0] ?? cookie;
  return res;
}

interface Opening {
  puzzle: PuzzleKey;
  view: PlayerView;
}

function spelledFrom(hand: readonly string[]): string {
  for (const a of hand)
    for (const b of hand)
      for (const c of hand) {
        const left = [...hand];
        const spells = [a, b, c].every((l) => {
          const i = left.indexOf(l);
          if (i >= 0) left.splice(i, 1);
          return i >= 0;
        });
        if (spells && lexicon.isWord(a + b + c)) return a + b + c;
      }
  throw new Error('No hint');
}

describe('GET /api/opening', () => {
  it('deals the starter in, on their own turn, without their own word', async () => {
    const res = await get();
    expect(res?.status).toBe(200);
    expect(res?.headers.get('cache-control')).toBe('private, no-store');
    const body = await res?.json<Opening>();
    expect(body?.puzzle).toMatch(/^own:/);
    expect(body?.view.firstSeat).toBe(1);
    expect(body?.view.words[1]).toBeNull();
    const own = puzzleFrom(body?.puzzle ?? WORDS)?.words[0].word ?? '?';
    expect(JSON.stringify(body).includes(own)).toBe(false);
  });

  it('keeps the same words until a hint for them is sent', async () => {
    const first = await (await get())?.json<Opening>();
    expect(await (await get())?.json()).toEqual(first);
  });

  it('plays a hint by the game’s rules', async () => {
    const { view } = (await (await get())?.json<Opening>()) ?? {};
    const played = await (await get(`?hint=${spelledFrom(view?.hand ?? [])}`))?.json<Opening>();
    expect(played?.view.turns).toHaveLength(1);
    expect(await (await get('?hint=ab'))?.json()).toEqual({ refused: 'too-short' });
    expect((await get('?hint=n0pe'))?.status).toBe(400);
  });

  it('says so up front when the phone is on too many teams', async () => {
    const seats = Array.from(
      { length: MAX_SEATS },
      (_, i) => `team-id-16-ch${String(i).padStart(3, '0')}.1.${'t'.repeat(32)}`,
    );
    expect((await get('', `seat=${seats.join('~')}`))?.status).toBe(409);
  });
});

describe('GET /api/puzzle', () => {
  const puzzle = (date: string) =>
    handleOnePhone(
      new Request(`https://two-down.test/api/puzzle/${date}`),
      world.env,
      new Date(`${DAY}T15:00:00Z`),
    );

  it('answers with the day’s puzzle, and only around that day', async () => {
    expect(await (await puzzle(DAY))?.json()).toMatchObject({
      date: DAY,
      words: puzzleFrom(dayKey(DAY))?.words,
    });
    expect((await puzzle('2026-12-24'))?.status).toBe(403);
    expect((await puzzle('soon'))?.status).toBe(400);
  });
});

describe('a game opened with a hint', () => {
  const opened = () => {
    const hand = Array.from(Object.values(puzzleFrom(WORDS)?.words[1] ?? {}).join(''));
    const outcome = openWithHint('team', DAY, WORDS, spelledFrom(hand));
    if (outcome?.kind !== 'changed') throw new Error('refused');
    return outcome.room;
  };

  it('waits for the partner’s move before it counts as begun', () => {
    const room = opened();
    expect(openingOf(room)).toMatchObject({ date: DAY, length: 6, game: 1 });
    expect(begun(room)).toBe(false);
    const word = puzzleFrom(WORDS)?.words[1].word ?? '';
    const next = judge(room, 2, { type: 'move', turn: 2, move: { kind: 'guess', word } }, lexicon);
    expect(next.kind === 'changed' && begun(next.room)).toBe(true);
  });

  it('lets the friend try an answer before they join', () => {
    const opening = openingOf(opened());
    if (!opening) throw new Error('refused');
    const start = answerHint(WORDS, opening, null);
    if (start?.kind !== 'changed') throw new Error('refused');
    expect(start.room.state.turns).toHaveLength(1);
    const word = spelledFrom(start.room.state.hands[2]);
    const tried = answerHint(WORDS, opening, word);
    expect(tried?.kind === 'changed' && tried.room.state.turns[1]?.seat).toBe(2);
    expect(answerHint(WORDS, opening, 'ab')).toMatchObject({ reply: { reason: 'too-short' } });
    expect(answerHint(WORDS, opening, 'n0pe')).toBeNull();
  });
});
