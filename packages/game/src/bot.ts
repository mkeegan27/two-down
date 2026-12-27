/**
 * How the bot plays: a partner for someone on their own. It takes a turn from
 * nothing but its own view of the game, the same one a person in its seat would
 * have, so it can't know its word before it's worked out.
 *
 * It's made to play like a person who's good at word games, not like a
 * computer. Of the words that fit its hints, only some come to mind: familiar
 * ones sooner, and more of them the more letters are in place. It guesses once
 * one of those stands out, so it can miss. Its hints are the best of a handful
 * it thinks of, not the best there is.
 *
 * Its moves look random but come from the game's `seed`, so a game picked up
 * again later has the same bot in it.
 */

import { colorWord } from './color.ts';
import { fits } from './down-to-one.ts';
import { canPass, type Move, type Turn } from './game.ts';
import { MIN_HINT_LENGTH, partnerOf } from './index.ts';
import type { PlayerView } from './view.ts';

type Hint = Extract<Turn, { kind: 'hint' }>;

/** A word the bot knows, and how familiar it is: 3 is uncommon, 5 is everyday. */
export interface KnownWord {
  word: string;
  zipf: number;
}

/** How many hints it thinks of before playing the best. */
const HINTS_IN_MIND = 12;
/** How readily words come to mind before it knows anything. Higher is sharper. */
const INSIGHT = -9.5;
/** What a letter in its spot is worth toward that, one that's only found, and a familiar word. */
const PLACED = 1.2;
const FOUND = 0.8;
const FAMILIAR = 1.2;
/** Every hint past this many helps a little more, so it's never stuck for long. */
const PATIENCE = 2;
const PERSISTENCE = 1.2;
/** It guesses once one word is this much of what it has in mind. */
const SURE_ENOUGH = 0.35;
/** One hint is only enough for a guess if it put this many letters in place. */
const QUICK_GUESS = 4;
/** Down to this few words, with this share of its letters in place, it works its word out. */
const OBVIOUS = 2;
const HALF = 0.5;
/** Down to this few words, it might try one that hasn't quite come to mind, this often. */
const FEW = 4;
const DARE = 0.35;
/** It doesn't put more new letters than this in place at once, which would hand over the word. */
const MOST_PLACED = 3;

/** The bot's move, on its turn. `words` is every word it knows. */
export function botMove(view: PlayerView, words: readonly KnownWord[], seed: string): Move {
  const them = partnerOf(view.seat);
  const chance = (what: string) => random(`${seed}:${what}`);
  const guess = view.solved[view.seat] ? null : bestGuess(view, words, chance);
  if (guess?.sure) return { kind: 'guess', word: guess.word };
  if (!view.solved[them]) {
    const hint = bestHintToGive(view, words, chance);
    if (hint) return { kind: 'hint', word: hint };
  }
  if (canPass(view, view.seat)) return { kind: 'pass' };
  // Out of hints, which takes far longer than any game lasts.
  return { kind: 'guess', word: guess?.word ?? '' };
}

/** What hints have shown: letters in their spot, and letters in the word whose spot isn't known. */
function told(hints: readonly Pick<Hint, 'word' | 'colors'>[]): { placed: number; found: number } {
  const spots = new Map<number, string>();
  const copies = new Map<string, number>();
  for (const { word, colors } of hints) {
    const row = new Map<string, number>();
    Array.from(word).forEach((letter, i) => {
      if (colors[i] === 'green') spots.set(i, letter);
      if (colors[i] !== 'grey') row.set(letter, (row.get(letter) ?? 0) + 1);
    });
    for (const [letter, n] of row) copies.set(letter, Math.max(n, copies.get(letter) ?? 0));
  }
  let letters = 0;
  for (const letter of new Set([...copies.keys(), ...spots.values()])) {
    const inSpots = [...spots.values()].filter((l) => l === letter).length;
    letters += Math.max(inSpots, copies.get(letter) ?? 0);
  }
  return { placed: spots.size, found: letters - spots.size };
}

const hintsFrom = (view: PlayerView, seat: number) =>
  view.turns.filter((t): t is Hint => t.kind === 'hint' && t.seat === seat);

/** The likeliest word it can think of for its own, and whether it would guess it now. */
function bestGuess(
  view: PlayerView,
  words: readonly KnownWord[],
  chance: (what: string) => number,
): { word: string; sure: boolean } | null {
  const them = partnerOf(view.seat);
  const length = view.lengths[view.seat];
  const hints = hintsFrom(view, them);
  const { placed, found } = told(hints);
  const turn = view.turns.length;
  const missed = new Set(
    view.turns.flatMap((t) => (t.kind === 'guess' && t.seat === view.seat ? [t.guess] : [])),
  );
  const possible = words.filter(
    ({ word }) =>
      word.length === length &&
      word !== view.words[them] &&
      !missed.has(word) &&
      hints.every((h) => fits(h.word, h.colors, word)),
  );
  const insight =
    INSIGHT +
    // Better some days than others.
    2 * chance('mood') +
    (7 / length) * (PLACED * placed + FOUND * found) +
    PERSISTENCE * Math.max(0, hints.length - PATIENCE);
  // Some words take their time to come to mind all game, and others only this turn.
  const inMind = possible.filter(
    ({ word, zipf }) =>
      insight +
        FAMILIAR * (zipf - 4) +
        0.7 * spread(chance(`word:${word}`)) +
        0.7 * spread(chance(`${turn}:${word}`)) >
      0,
  );
  const likely = ({ zipf }: KnownWord) => 10 ** (zipf / 2);
  // It works a word out if its hints leave hardly any other. That's once it has nearly every
  // letter, or one fewer if its partner is done and waiting on it. Otherwise it may try one now and then.
  const workedOut =
    (hints.length >= PATIENCE &&
      possible.length <= OBVIOUS &&
      placed >= HALF * length &&
      placed + found >= length - (view.solved[them] ? 2 : 1)) ||
    (hints.length > PATIENCE && possible.length <= FEW && chance(`dare:${turn}`) < DARE);
  const best = mostFamiliar(inMind) ?? mostFamiliar(workedOut ? possible : []);
  if (!best) return possible[0] ? { word: possible[0].word, sure: false } : null;
  const all = (inMind.length > 0 ? inMind : [best]).reduce((sum, w) => sum + likely(w), 0);
  const early = hints.length < 2 && placed < QUICK_GUESS;
  const sure = !early && (likely(best) / all >= SURE_ENOUGH || view.solved[them]);
  return { word: best.word, sure };
}

function mostFamiliar(words: readonly KnownWord[]): KnownWord | undefined {
  return words.reduce<KnownWord | undefined>((a, b) => (a && a.zipf >= b.zipf ? a : b), undefined);
}

/** The most telling of a handful of hints it thinks of, familiar and short ones first. */
function bestHintToGive(
  view: PlayerView,
  words: readonly KnownWord[],
  chance: (what: string) => number,
): string | null {
  const secret = view.words[partnerOf(view.seat)] ?? '';
  const given = hintsFrom(view, view.seat);
  const before = told(given);
  const turn = view.turns.length;
  const ideas = words
    .filter(
      ({ word }) =>
        word.length >= MIN_HINT_LENGTH &&
        !word.includes(secret) &&
        given.every((h) => h.word !== word) &&
        spells(view.hand, word),
    )
    .map(({ word, zipf }) => {
      const weight = Math.exp(FAMILIAR * (zipf - 4) - 0.35 * Math.max(0, word.length - 4));
      // Drawing by weight without putting any back: the smallest of these come out first.
      return { word, order: -Math.log(1 - chance(`idea:${turn}:${word}`)) / weight };
    })
    .sort((a, b) => a.order - b.order);

  let best: string | null = null;
  let most = -Infinity;
  let looked = 0;
  for (const { word } of ideas) {
    const after = told([...given, { word, colors: colorWord(word, secret) }]);
    const placed = after.placed - before.placed;
    if (placed > MOST_PLACED) continue;
    // A letter put in its spot counts even if it was found already.
    const news = placed * 2 + (after.found - before.found) + chance(`mood:${turn}:${word}`) / 2;
    if (news > most) {
      most = news;
      best = word;
    }
    looked += 1;
    if (looked === HINTS_IN_MIND) break;
  }
  return best;
}

function spells(hand: readonly string[], word: string): boolean {
  if (word.length > hand.length) return false;
  const left = [...hand];
  return Array.from(word).every((letter) => {
    const i = left.indexOf(letter);
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });
}

/** From an even chance to a spread around zero: mostly small, now and then large. */
const spread = (x: number) => Math.log((x + 1e-6) / (1 - x + 1e-6));

/** A number from 0 up to 1 that's always the same for the same text. */
function random(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Stirred, so texts that differ only at the end come out far apart.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
