import { describe, expect, it } from 'vitest';
import type { PlayerView } from '@two-down/game';
import { lexicon, puzzleOn } from './api';
import { answerHint, handleOpening, mayOpen, openingOf, openWithHint } from './opening';
import { begun, judge } from './referee';

// An even-numbered day, when seat 2 would go first without a hint.
const NOW = new Date('2026-12-19T15:00:00Z');
const DAY = '2026-12-19';
const get = (query: string, cookie = '') =>
  handleOpening(
    new Request(`https://two-down.test/api/opening?timeZone=UTC${query}`, { headers: { cookie } }),
    NOW,
  );

/** The first real word the tiles in `view` can spell. Never shown, so a failure can't spoil a puzzle. */
async function aHint(): Promise<string> {
  const body = await get('')?.json<{ view: PlayerView }>();
  return spelledFrom(body?.view.hand ?? []);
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
    const res = get('');
    expect(res?.status).toBe(200);
    expect(res?.headers.get('cache-control')).toBe('private, no-store');
    const body = await res?.json<{ date: string; view: PlayerView }>();
    expect(body?.date).toBe(DAY);
    expect(body?.view.firstSeat).toBe(1);
    expect(body?.view.words[1]).toBeNull();
    const own = puzzleOn(DAY)?.words[0].word ?? '?';
    expect(JSON.stringify(body).includes(own)).toBe(false);
  });

  it('plays a hint by the game’s rules', async () => {
    const played = await get(`&hint=${await aHint()}`)?.json<{ view: PlayerView }>();
    expect(played?.view.turns).toHaveLength(1);
    expect(await get('&hint=ab')?.json()).toEqual({ refused: 'too-short' });
    expect(get('&hint=n0pe')?.status).toBe(400);
  });

  it('says so up front when the phone is on too many teams', () => {
    const seats = Array.from({ length: 6 }, (_, i) => `team-id-16-char${i}.1.${'t'.repeat(32)}`);
    expect(get('', `seat=${seats.join('~')}`)?.status).toBe(409);
  });
});

describe('a game opened with a hint', () => {
  it('waits for the partner’s move before it counts as begun', async () => {
    const outcome = openWithHint('team', DAY, await aHint());
    if (outcome?.kind !== 'changed') throw new Error('refused');
    expect(openingOf(outcome.room)).toMatchObject({ date: DAY, length: 7 });
    expect(begun(outcome.room)).toBe(false);
    const word = puzzleOn(DAY)?.words[1].word ?? '';
    const next = judge(
      outcome.room,
      2,
      { type: 'move', turn: 2, move: { kind: 'guess', word } },
      lexicon,
    );
    expect(next.kind === 'changed' && begun(next.room)).toBe(true);
  });

  it('lets the friend try an answer before they join', async () => {
    const outcome = openWithHint('team', DAY, await aHint());
    const opening = outcome?.kind === 'changed' ? openingOf(outcome.room) : null;
    if (!opening) throw new Error('refused');
    const start = answerHint(opening, null);
    if (start?.kind !== 'changed') throw new Error('refused');
    expect(start.room.state.turns).toHaveLength(1);
    const word = spelledFrom(start.room.state.hands[2]);
    const tried = answerHint(opening, word);
    expect(tried?.kind === 'changed' && tried.room.state.turns[1]?.seat).toBe(2);
    expect(answerHint(opening, 'ab')).toMatchObject({ reply: { reason: 'too-short' } });
    expect(answerHint(opening, 'n0pe')).toBeNull();
  });

  it('may be for today or last night, and nothing else', () => {
    expect(mayOpen(DAY, DAY)).toBe(true);
    expect(mayOpen('2026-12-18', DAY)).toBe(true);
    for (const date of ['2026-12-17', '2026-12-20', undefined]) {
      expect(mayOpen(date, DAY)).toBe(false);
    }
  });
});
