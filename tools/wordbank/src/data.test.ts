/**
 * Content gate: the committed data is exactly what the scripts build. The real
 * puzzles are encrypted, so the live site's deploy checks those (cli/unlock.ts).
 */
import { readFileSync } from 'node:fs';
import { weekday } from '@two-down/game';
import {
  applyMove,
  botMove,
  colorWord,
  currentSeat,
  newGame,
  setLexicon,
  viewFor,
  type GameState,
  type KnownWord,
  type Move,
} from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { buildBot, serializeBot, type BotData } from './bot.ts';
import { buildBank, readBank, readReview, serializeBank } from './bank.ts';
import { buildParty, serializeParty } from './party.ts';
import { schedulable } from './schedule.ts';
import { buildSolo, serializeSolo, type SoloData } from './solo.ts';
import { buildSamples, serializeSamples } from './samples.ts';
import { dataPath, readDictionary, readFamiliarity } from './words.ts';

const read = (name: string) => readFileSync(dataPath(name), 'utf8');
const bank = readBank();

describe('committed data', () => {
  it('rebuilds the bank byte for byte', { timeout: 180_000 }, () => {
    const rebuilt = buildBank(readDictionary(), readFamiliarity(), readReview());
    expect(serializeBank(rebuilt) === read('bank.json')).toBe(true);
  });

  it('keeps blocked words out of the play dictionary', () => {
    const blocked = readFileSync(new URL('../blocklist.txt', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line && !line.startsWith('#'));
    const dictionary = new Set(readDictionary());
    expect(blocked.filter((w) => dictionary.has(w))).toEqual([]);
  });

  it('keeps vetoed words out of the bank', () => {
    const inBank = new Set(bank.map((w) => w.word));
    expect(readReview().vetoed.filter((w) => inBank.has(w))).toEqual([]);
  });
});

describe('words players have already seen', () => {
  it('are never real answers: How to play shows DOLPHIN and HARVEST', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    expect(['dolphin', 'harvest'].filter((w) => real.has(w))).toEqual([]);
  });
});

describe('sample puzzles', () => {
  const samples = buildSamples(bank);

  // Also catches the real puzzles being committed here by mistake, without printing them.
  it('are what is committed', () => {
    expect(serializeSamples(samples) === read('puzzles.json')).toBe(true);
  });

  it('use no word a real puzzle can', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    const words = [
      ...samples.schedule.puzzles,
      ...samples.practice.puzzles,
      ...samples.extra.puzzles,
    ].flatMap((p) => p.words.map((w) => w.word));
    expect(words.filter((w) => real.has(w))).toEqual([]);
    expect(new Set(words).size).toBe(words.length);
  });

  it('repeat in whole weeks, with 8 letters on Sundays', () => {
    const { puzzles } = samples.schedule;
    expect(puzzles.length % 7).toBe(0);
    for (const { date, words } of puzzles) {
      expect(words[0].word.length).toBe(weekday(date) === 0 ? 8 : 7);
    }
  });
});

describe('the lab’s solo puzzles', () => {
  it('are what is committed', { timeout: 60_000 }, () => {
    const rebuilt = serializeSolo(buildSolo(bank, readFamiliarity(), readReview().vetoed));
    expect(rebuilt === read('solo.json')).toBe(true);
  });

  it('use no word a real puzzle can', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    const { downToOne, whatFits } = JSON.parse(read('solo.json')) as SoloData;
    const words = [...downToOne.map((t) => t.word), ...whatFits.flatMap((r) => r.fits)];
    expect(words.filter((w) => real.has(w))).toEqual([]);
  });

  it('leave no obvious hint inside a word, unless it’s off limits', () => {
    const { downToOne } = JSON.parse(read('solo.json')) as SoloData;
    const familiarity = readFamiliarity();
    const obvious = [...familiarity.keys()].filter(
      (w) => w.length >= 5 && w.length <= 7 && (familiarity.get(w) ?? 0) >= 3.8,
    );
    for (const { word, offLimits, best } of downToOne) {
      const inside = obvious.filter((w) => w !== word && word.includes(w));
      expect(inside.filter((w) => !offLimits || !w.includes(offLimits))).toEqual([]);
      if (offLimits) expect(best.filter((h) => h.includes(offLimits))).toEqual([]);
    }
  });
});

describe('hint party words', () => {
  const party = buildParty(bank, readFamiliarity());

  it('are what is committed', () => {
    expect(serializeParty(party) === read('party.json')).toBe(true);
  });

  it('use no word a real puzzle can, and robots know them all', () => {
    const real = new Set(schedulable(bank, false).map((w) => w.word));
    const robots = new Set(party.robots.split(' '));
    expect(party.secrets.filter((s) => real.has(s.word)).length).toBe(0);
    expect(party.secrets.filter((s) => !robots.has(s.word)).length).toBe(0);
  });
});

describe('the games with the bot', () => {
  const solo = JSON.parse(read('solo.json')) as SoloData;
  const { games, knows } = JSON.parse(read('bot.json')) as BotData;
  const words: KnownWord[] = knows.flatMap(({ zipf, words }) =>
    words.split(' ').map((word) => ({ word, zipf })),
  );

  it('are what is committed', { timeout: 60_000 }, () => {
    const rebuilt = serializeBot(buildBot(bank, readFamiliarity(), readReview().vetoed, solo));
    expect(rebuilt === read('bot.json')).toBe(true);
  });

  it('use no word a real puzzle or another solo game can, and none twice', () => {
    const elsewhere = new Set([
      ...schedulable(bank, false).map((w) => w.word),
      ...solo.downToOne.map((t) => t.word),
      ...solo.whatFits.flatMap((r) => r.fits),
    ]);
    const secrets = games.flatMap((g) => g.words.map((w) => w.word));
    expect(secrets.filter((w) => elsewhere.has(w))).toEqual([]);
    expect(new Set(secrets).size).toBe(secrets.length);
  });

  /** A short hint that tells the bot something, though rarely the best there is. */
  function hintFor(state: GameState): string {
    const secret = state.puzzle.words[1].word;
    const played = new Set(state.turns.flatMap((t) => (t.kind === 'hint' ? [t.word] : [])));
    const fair = words.filter(({ word }) => {
      if (played.has(word) || word.length > 5 || word.includes(secret)) return false;
      const left = [...state.hands[1]];
      return Array.from(word).every((l) => left.includes(l) && left.splice(left.indexOf(l), 1));
    });
    const found = (w: string) => colorWord(w, secret).filter((c) => c !== 'grey').length;
    const best = fair.toSorted((a, b) => found(b.word) - found(a.word) || b.zipf - a.zipf);
    return (best[(state.turns.length * 3) % 12] ?? best[0])?.word ?? '';
  }

  it('can all be won with a fair partner, without the bot being too quick or too slow', () => {
    const lexicon = setLexicon(words.map((w) => w.word));
    const hintsNeeded = games.map(({ words: puzzle }, i) => {
      // The player only gives hints, to see how the bot does with its own word.
      let state = newGame({ words: puzzle }, { firstSeat: 1, maxTurns: null });
      while (!state.solved[2]) {
        const seat = currentSeat(state);
        const move: Move =
          seat === 1
            ? { kind: 'hint', word: hintFor(state) }
            : botMove(viewFor(state, 2), words, `game-${i + 1}`);
        const played = applyMove(state, seat, move, lexicon);
        if (!played.ok) throw new Error(`Game ${i + 1}: ${played.error}`);
        state = played.state;
      }
      return state.turns.filter((t) => t.kind === 'hint' && t.seat === 1).length;
    });
    const average = hintsNeeded.reduce((a, b) => a + b, 0) / hintsNeeded.length;
    expect(Math.min(...hintsNeeded)).toBeGreaterThan(1);
    expect(Math.max(...hintsNeeded)).toBeLessThan(10);
    expect(average).toBeGreaterThan(2.3);
    expect(average).toBeLessThan(4.5);
  });
});
