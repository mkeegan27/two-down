/**
 * Tile colors. A hint is colored against the partner's secret, Wordle-style,
 * but only the tiles the hinter just placed get a color.
 *
 * Position counts from the start of the word just played: the 3rd letter of
 * that word is green if the secret's 3rd letter is the same.
 *
 * Repeated letters work like Wordle. Greens claim their letter first, then the
 * remaining placed tiles take yellows left to right while the secret still has
 * unclaimed copies of that letter; the rest are grey. Tiles already on the
 * board take no part: they were colored when they were placed, often against
 * the other secret, so they say nothing about this one.
 */

export type TileColor = 'green' | 'yellow' | 'grey';

/**
 * Colors for the placed tiles of a played word, in the order of `placed`.
 *
 * @param word The whole word as it reads on the board, including tiles already there.
 * @param placed Indexes into `word` of the tiles just placed, ascending.
 * @param secret The word the tiles are colored against.
 */
export function colorPlay(word: string, placed: readonly number[], secret: string): TileColor[] {
  const unclaimed = new Map<string, number>();
  for (const ch of secret) unclaimed.set(ch, (unclaimed.get(ch) ?? 0) + 1);

  const colors = placed.map((i): TileColor | null => {
    const ch = word[i];
    if (ch === undefined || ch !== secret[i]) return null;
    unclaimed.set(ch, (unclaimed.get(ch) ?? 0) - 1);
    return 'green';
  });

  return placed.map((i, n) => {
    const green = colors[n];
    if (green) return green;
    const ch = word[i] ?? '';
    const left = unclaimed.get(ch) ?? 0;
    if (left <= 0) return 'grey';
    unclaimed.set(ch, left - 1);
    return 'yellow';
  });
}
