/**
 * Tile colors. A hint word is colored against the partner's secret exactly
 * like a Wordle row: green for the right letter in the right spot, yellow for
 * a letter that's in the word somewhere else, grey for one that isn't.
 *
 * Position counts from the start of the hint: the 3rd letter of the hint is
 * green if the secret's 3rd letter is the same. A hint can be shorter or
 * longer than the secret; letters past the secret's end can only be yellow.
 *
 * Repeated letters work like Wordle. Greens claim their letter first, then
 * the rest take yellows left to right while the secret still has unclaimed
 * copies of that letter; the others are grey.
 */

export type TileColor = 'green' | 'yellow' | 'grey';

/** The colors of each letter of `word`, against `secret`. Both lowercase. */
export function colorWord(word: string, secret: string): TileColor[] {
  const letters = Array.from(word);
  const unclaimed = new Map<string, number>();
  for (const ch of secret) unclaimed.set(ch, (unclaimed.get(ch) ?? 0) + 1);

  const greens = letters.map((ch, i) => {
    if (ch !== secret[i]) return false;
    unclaimed.set(ch, (unclaimed.get(ch) ?? 0) - 1);
    return true;
  });

  return letters.map((ch, i) => {
    if (greens[i]) return 'green';
    const left = unclaimed.get(ch) ?? 0;
    if (left <= 0) return 'grey';
    unclaimed.set(ch, left - 1);
    return 'yellow';
  });
}
