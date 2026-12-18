/**
 * Building a hint: the word a player is spelling from their tiles before they
 * play it. The hand works as a keyboard. Each letter remembers which tile it
 * came from, so with two A's the one you tapped is the one that's used.
 *
 * Pure functions over plain values; the store keeps the draft in a signal.
 */

export interface DraftTile {
  letter: string;
  /** The index of the hand tile it came from. */
  slot: number;
}

export type Draft = readonly DraftTile[];

export function draftWord(draft: Draft): string {
  return draft.map((t) => t.letter).join('');
}

/** Which hand tiles are in the draft. */
export function usedSlots(hand: readonly string[], draft: Draft): boolean[] {
  const taken = new Set(draft.map((t) => t.slot));
  return hand.map((_, i) => taken.has(i));
}

/**
 * Adds `letter` to the end of the draft, from hand tile `slot` if that's the
 * one tapped and it's free, or else from the first free tile with that letter.
 * Returns null when no free tile has it.
 */
export function addLetter(
  hand: readonly string[],
  draft: Draft,
  letter: string,
  slot?: number,
): Draft | null {
  const used = usedSlots(hand, draft);
  const free = (i: number) => hand[i] === letter && !used[i];
  const from = slot !== undefined && free(slot) ? slot : hand.findIndex((_, i) => free(i));
  return from < 0 ? null : [...draft, { letter, slot: from }];
}

export function removeLast(draft: Draft): Draft {
  return draft.slice(0, -1);
}

/**
 * A new layout for the hand: `order[k]` is the hand tile shown in spot `k`.
 * Shuffling only moves tiles on screen; each keeps its index, so a draft
 * spelled before the shuffle still points at the right tiles. The new
 * layout always reads differently from the old one when it can.
 */
export function shuffleOrder(
  hand: readonly string[],
  order: readonly number[],
  random: () => number = Math.random,
): number[] {
  const spelled = (o: readonly number[]) => o.map((i) => hand[i]).join('');
  const before = spelled(order);
  let next = [...order];
  // Ten tries is plenty: only a hand of one repeated letter can't change.
  for (let attempt = 0; attempt < 10; attempt++) {
    next = [...order];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const held = next[i] ?? i;
      next[i] = next[j] ?? j;
      next[j] = held;
    }
    if (spelled(next) !== before) break;
  }
  return next;
}
