import { signal } from '@preact/signals';
import { beats, mergeWords, soloLetters as letters, type SoloWord } from '@two-down/game';
import { loadSolo, saveSolo } from '../../lib/storage';
import { nextTarget, type Target } from './rules';

export { beats, letters };

/** Every word you've cleared, with its best score, and the word that's next. */
export const scores = signal(loadSolo());

export const cleared = (id: string): SoloWord | undefined =>
  scores.value.words.find((w) => w.id === id);

export const bestOf = (word: SoloWord): readonly string[] => word.bests.at(-1) ?? [];

/** "1 hint, 4 letters" */
export function scoreText(hints: readonly string[]): string {
  return `${hints.length} ${hints.length === 1 ? 'hint' : 'hints'}, ${letters(hints)} letters`;
}

/** Whether no familiar hint is shorter than the one that did it. */
export function shortestKnown(
  target: Pick<Target, 'fewest'> | undefined,
  hints: readonly string[],
) {
  return target?.fewest !== undefined && hints.length === 1 && letters(hints) <= target.fewest;
}

/** The next word after `id` that hasn't been cleared yet. */
export function upNext(id: string, played: readonly string[]): Target | undefined {
  let next = nextTarget(id, played);
  while (next && cleared(next.id)) next = nextTarget(next.id, played);
  return next;
}

/** Notes that a word is being played, so the start screen can offer it again. */
export function noteNext({ id, word }: Target): void {
  if (cleared(id)) return;
  scores.value = { ...scores.value, next: { id, word } };
  saveSolo(scores.value);
}

/** Keeps the hints that cleared a word if they're its best yet, and says what they beat. */
export function keepScore(
  target: Target,
  hints: readonly string[],
  played: readonly string[],
): { before: readonly string[] | null } {
  const { words, next } = scores.value;
  const old = cleared(target.id);
  const before = old ? bestOf(old) : null;
  if (old && before && !beats(hints, before)) return { before };
  const word = { id: target.id, word: target.word, bests: [...(old?.bests ?? []), hints] };
  scores.value = {
    ...scores.value,
    words: old ? words.map((w) => (w === old ? word : w)) : [...words, word],
    next,
  };
  if (!old) {
    const after = upNext(target.id, played);
    scores.value = { ...scores.value, next: after ? { id: after.id, word: after.word } : null };
  }
  saveSolo(scores.value);
  return { before };
}

/** Adds the scores the server has. */
export function addScores(theirs: readonly SoloWord[], played: readonly string[]): void {
  const { words, next } = scores.value;
  scores.value = { ...scores.value, words: mergeWords(words, theirs) };
  // Another phone may have cleared what was next here.
  if (theirs.length > 0 && (!next || cleared(next.id))) {
    const after = upNext(scores.value.words.at(-1)?.id ?? '', played);
    scores.value = { ...scores.value, next: after ? { id: after.id, word: after.word } : null };
  }
  saveSolo(scores.value);
}
