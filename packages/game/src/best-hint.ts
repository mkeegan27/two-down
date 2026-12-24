/**
 * The hint that told the partner the most, for a nod on the results screen
 * and the stats.
 *
 * Every letter of a word goes from unknown, to found (in the word, spot not
 * known yet), to placed (right spot). A hint scores a point for each step it
 * moves a letter along, so a letter placed from nothing is worth two. Only
 * news counts: repeating what earlier hints showed scores nothing.
 */

import type { Turn } from './game.ts';
import type { Seat } from './index.ts';

type Hint = Extract<Turn, { kind: 'hint' }>;

export interface BestHint {
  hint: Hint;
  /** Letters it was the first to put in their spot. */
  placed: number;
  /** Letters it was the first to show are in the word, still without a spot. */
  found: number;
  /** Its score, to compare it with the best hints of other games. */
  steps: number;
}

/** What one player has been told about their word so far. */
class Told {
  private readonly spots = new Map<number, string>();
  /** The most copies of each letter any one hint has shown to be in the word. */
  private readonly copies = new Map<string, number>();

  /** Adds a hint and returns what was news in it. */
  add(hint: Hint): { placed: number; found: number; steps: number } {
    const row = new Map<string, number>();
    const before = new Map<string, number>();
    for (const letter of hint.word) before.set(letter, this.unplaced(letter));

    let placed = 0;
    Array.from(hint.word).forEach((letter, i) => {
      const color = hint.colors[i];
      if (color === 'green' && !this.spots.has(i)) {
        this.spots.set(i, letter);
        placed += 1;
      }
      if (color === 'green' || color === 'yellow') row.set(letter, (row.get(letter) ?? 0) + 1);
    });
    for (const [letter, n] of row) {
      this.copies.set(letter, Math.max(n, this.copies.get(letter) ?? 0));
    }

    let found = 0;
    let steps = placed * 2;
    for (const [letter, was] of before) {
      const change = this.unplaced(letter) - was;
      steps += change;
      found += Math.max(0, change);
    }
    return { placed, found, steps };
  }

  /** Copies of `letter` known to be in the word whose spot isn't. */
  private unplaced(letter: string): number {
    const placed = [...this.spots.values()].filter((l) => l === letter).length;
    return Math.max(0, (this.copies.get(letter) ?? 0) - placed);
  }
}

/** The best hint of the game, the earlier one on a tie, or null if none told anything. */
export function bestHint(turns: readonly Turn[]): BestHint | null {
  const told: Record<Seat, Told> = { 1: new Told(), 2: new Told() };
  let best: BestHint | null = null;
  let most = 0;
  for (const turn of turns) {
    if (turn.kind !== 'hint') continue;
    // Keyed by who gave it: a player's hints are all about their partner's word.
    const { placed, found, steps } = told[turn.seat].add(turn);
    if (steps > most) {
      most = steps;
      best = { hint: turn, placed, found, steps };
    }
  }
  return best;
}
