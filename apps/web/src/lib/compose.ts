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
