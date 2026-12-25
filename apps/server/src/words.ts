/**
 * Which words a game gets. Seeing a puzzle at all spoils it, since your
 * partner's word is in front of you from the first hint. So every puzzle is
 * held for both players, on a list each of them has (see player.ts), before
 * either is shown it.
 *
 * A puzzle's key says where its words are: `day:2026-12-28` is that day's
 * puzzle, and `own:17` is number 17 in the pool of 6-letter words a pair can
 * have to themselves. A third of that pool is kept for invites, which go out
 * before anyone knows who will open them.
 */

import type { IsoDate } from '@two-down/game';

export type PuzzleKey = `day:${IsoDate}` | `own:${number}`;

export const dayKey = (date: IsoDate): PuzzleKey => `day:${date}`;
export const ownKey = (index: number): PuzzleKey => `own:${index}`;
export const isDaily = (key: string) => key.startsWith('day:');

/** Reads a key a phone sent back, or null if it isn't one. */
export function parseOwnKey(raw: unknown): PuzzleKey | null {
  return typeof raw === 'string' && /^own:\d{1,5}$/.test(raw) ? (raw as PuzzleKey) : null;
}

/** By place in the pool, so a puzzle stays on its side as the pool grows. */
const forInvites = (index: number) => index % 3 === 0;

/** The words kept for invites, in an order set by `salt`: two senders rarely start on the same ones. */
export const invitePool = (size: number, salt: string) => pool(size, salt, forInvites);

/** The words for everything else, in an order set by `salt`. */
export const pairPool = (size: number, salt: string) => pool(size, salt, (i) => !forInvites(i));

function pool(size: number, salt: string, keep: (index: number) => boolean): PuzzleKey[] {
  return Array.from({ length: size }, (_, i) => i)
    .filter(keep)
    .map((i) => ({ i, at: hash(`${salt}:${i}`) }))
    .sort((a, b) => a.at - b.at || a.i - b.i)
    .map(({ i }) => ownKey(i));
}

/** FNV-1a: the same order every time, and no use for secrets. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** A puzzle someone has been given: the game it was for, and when. */
export interface Given {
  game: string;
  at: number;
}
export type GivenList = Partial<Record<PuzzleKey, Given>>;

/** One player's list, on the server. */
export interface Person {
  given(): Promise<GivenList>;
  /**
   * Puts `key` on the list for `game`. False if it's there already for some
   * other game, unless that's the time they had it last, `again`.
   */
  hold(key: PuzzleKey, game: string, again?: number): Promise<boolean>;
  /** Takes back a hold nobody saw, leaving the list as it was. */
  letGo(key: PuzzleKey, game: string, before?: Given): Promise<void>;
}

/** Whether `key` is new to this player, or is what they were given for this very game. */
const isNew = (list: GivenList, key: PuzzleKey, game: string) =>
  list[key] === undefined || list[key].game === game;

/**
 * Holds a puzzle for everyone in `people`, and says which: the first of
 * `wanted` that's new to all of them, or, once they've had everything, the one
 * they had longest ago. A day's puzzle is never given twice.
 *
 * Other games can be picking for the same people at the same moment. Each hold
 * is checked where the list is kept, so if one has just gone to another game,
 * everything held here is let go and it looks again.
 */
export async function pickFor(
  people: readonly Person[],
  wanted: readonly PuzzleKey[],
  game: string,
): Promise<PuzzleKey> {
  for (let tries = 0; tries < 50; tries++) {
    const lists = await Promise.all(people.map((p) => p.given()));
    const lastHad = (key: PuzzleKey) =>
      Math.max(0, ...lists.map((l) => (isNew(l, key, game) ? 0 : (l[key]?.at ?? 0))));
    const key =
      wanted.find((k) => lists.every((l) => isNew(l, k, game))) ??
      wanted
        .filter((k) => !isDaily(k))
        .reduce<PuzzleKey | null>((a, b) => (a && lastHad(a) <= lastHad(b) ? a : b), null);
    if (!key) throw new Error('No puzzles to pick from');

    const held: number[] = [];
    for (const [i, person] of people.entries()) {
      if (!(await person.hold(key, game, lists[i]?.[key]?.at))) break;
      held.push(i);
    }
    if (held.length === people.length) return key;
    for (const i of held) await people[i]?.letGo(key, game, lists[i]?.[key]);
  }
  throw new Error('Couldn’t settle on a puzzle');
}
