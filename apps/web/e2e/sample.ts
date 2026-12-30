import { expect, type Page } from '@playwright/test';
import {
  applyMove,
  currentSeat,
  newGame,
  viewFor,
  type GameState,
  type PastGame,
  type Puzzle,
} from '@two-down/game';

/**
 * The sample game. Sam (seat 1, who goes first on puzzle 1) solves
 * DOLPHIN and holds HARVEST + OUNC; Maya (seat 2) solves HARVEST and holds
 * DOLPHIN + EARS. The real API checks the words; only the puzzle is swapped in.
 */
export const SAMPLE = {
  date: '2026-12-18',
  words: [
    { word: 'dolphin', decoys: 'ears' },
    { word: 'harvest', decoys: 'ounc' },
  ],
};

/**
 * How long the results may take after the last guess. The celebration plays by itself first,
 * and takes nearly 5 seconds of this. Much longer than that, and a win feels stuck.
 */
export const WIN = { timeout: 7_000 };

/** Marks this phone as one that has played before, so the start screen opens on today's puzzle. */
export async function playedBefore(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('2down:played', 'true');
  });
}

/** Marks this phone's player as one who knows how turns go, so none of them is guided. */
export async function knowsTurns(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('2down:learned', '["two-phones"]');
  });
}

/** What a phone's camera, clock and home bar cover at each edge, in px. */
export interface Covered {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

/** Stands in for a phone that covers the page's edges, as browsers on a computer cover nothing. */
export async function coverEdges(page: Page, covered: Covered) {
  await page.addInitScript((edges) => {
    const sheet = new CSSStyleSheet();
    const rules = Object.entries(edges).map(([edge, px]) => `--safe-${edge}: ${px}px;`);
    sheet.replaceSync(`:root { ${rules.join(' ')} }`);
    document.adoptedStyleSheets = [sheet];
  }, covered);
}

/** Waits for every screen, tile and key animation to finish. */
export async function settle(page: Page) {
  await page.evaluate(() => {
    // What's still loading moves for as long as it takes.
    const ending = document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    return Promise.allSettled(ending.map((a) => a.finished));
  });
}

/**
 * Waits for a screen to open. It moves focus to its heading a moment after it
 * appears, so anything typed before that can land outside the field.
 */
export async function opened(page: Page, heading: string) {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeFocused();
}

/**
 * From here on, notes each time one screen dissolves into another, by their headings. Call what
 * this returns for the list so far. A screen listed twice is one that flickered.
 */
export async function dissolves(page: Page): Promise<() => Promise<[string, string][]>> {
  const seen = await page.evaluateHandle(() => {
    const seen: [string, string][] = [];
    const heading = () => document.querySelector('h1')?.textContent ?? 'nothing';
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (draw) =>
      start(async () => {
        // The browser has just taken its picture of the old screen.
        const from = heading();
        if (typeof draw === 'function') await draw();
        seen.push([from, heading()]);
      });
    return seen;
  });
  return () => seen.jsonValue();
}

/** Opens the app on test puzzle 1 with the sample swapped in, and names the players. */
export async function startSample(page: Page, puzzle: typeof SAMPLE = SAMPLE) {
  await page.clock.setFixedTime(new Date('2026-12-18T08:00:00'));
  await page.route('**/api/puzzle/*', (route) => route.fulfill({ json: puzzle }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Same room? One phone' }).click();
  await opened(page, 'Who’s playing?');
  await page.getByLabel(/First player/).fill('Sam');
  await page.getByLabel(/Second player/).fill('Maya');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pass the phone to Sam' }),
  ).toBeFocused();
}

/** Keyboard only: focus a control and press it with Enter. */
export async function press(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name }).focus();
  await page.keyboard.press('Enter');
}

/** Hands the phone over by keyboard and waits for the turn to open on its heading. */
export async function startTurn(page: Page, player: string) {
  // The hand-off screen focuses its heading as it opens; wait for that first.
  await expect(
    page.getByRole('heading', { level: 1, name: `Pass the phone to ${player}` }),
  ).toBeFocused();
  await press(page, `I’m ${player}`);
  await expect(page.getByRole('heading', { level: 1, name: `${player}’s turn` })).toBeFocused();
}

/** A real word of three letters from the tiles this phone holds. */
export async function shortHint(page: Page): Promise<string> {
  const res = await page.request.get('/api/team/today');
  return realWord(page, ((await res.json()) as { view: { hand: string[] } }).view.hand);
}

/** A real word of three letters from `hand`. */
export async function realWord(page: Page, hand: string[]): Promise<string> {
  const tries = hand.flatMap((a, i) =>
    hand.flatMap((b, j) =>
      hand.flatMap((c, k) => (i !== j && j !== k && i !== k ? [a + b + c] : [])),
    ),
  );
  for (let i = 0; i < tries.length; i += 16) {
    const res = await page.request.get(`/api/words?w=${tries.slice(i, i + 16).join(',')}`);
    const { words } = (await res.json()) as { words: Record<string, boolean> };
    const found = Object.keys(words).find((w) => words[w]);
    if (found) return found;
  }
  throw new Error('No three-letter word in this hand');
}

/**
 * A finished game as Maya (seat 2) finds it on the list. Sam's word is first, and
 * both are solved after `turns` turns, unless it was `revealed` with only Sam's found.
 * The words are ones the daily never uses: SAMPLE's, or from data/puzzles.json.
 */
export function finishedGame(
  date: string,
  [sams, mayas]: readonly [string, string],
  turns: number,
  { revealed = false, ...which }: { revealed?: boolean } & Pick<PastGame, 'extra' | 'invite'> = {},
): PastGame {
  const puzzle = { words: [sams, mayas].map((word) => ({ word, decoys: '' })) };
  let state = newGame(puzzle as unknown as Puzzle, { firstSeat: 1, maxTurns: null });
  const taken = () => state.turns.length;
  while (taken() < turns) {
    const seat = currentSeat(state);
    const [own, partners] = seat === 1 ? [sams, mayas] : [mayas, sams];
    // Hints get longer as they go; the last turns are the guesses.
    const last = revealed ? seat === 1 && taken() >= turns - 2 : taken() >= turns - 2;
    const word = last ? own : partners.slice(0, 3 + Math.floor(taken() / 2));
    const played = applyMove(
      state,
      seat,
      { kind: last ? 'guess' : 'hint', word },
      { isWord: () => true },
    );
    if (!played.ok) throw new Error(played.error);
    state = played.state;
  }
  return {
    id: which.extra === undefined ? date : `extra-${which.extra}`,
    date,
    ...which,
    view: viewFor(state, 2, revealed),
  };
}

/**
 * Puts the sample game on the phone as one with the bot, played as far as `turns`. The player
 * solves DOLPHIN and goes first.
 */
export async function startBot(page: Page, turns: GameState['turns'] = [], first: 1 | 2 = 1) {
  const fresh = newGame({ words: SAMPLE.words } as unknown as Puzzle, {
    firstSeat: first,
    maxTurns: null,
  });
  const got = (seat: 1 | 2) =>
    turns.some((t) => t.kind === 'guess' && t.correct && t.seat === seat);
  const solved = { 1: got(1), 2: got(2) };
  const game = { n: 1, state: { ...fresh, turns, solved }, gaveUp: false };
  await page.addInitScript(
    (saved) => {
      localStorage.setItem('2down:played', 'true');
      localStorage.setItem('2down:learned', '["two-phones"]');
      // Only the first time, so a reload finds the game as it was left.
      if (!localStorage.getItem('2down:bot')) localStorage.setItem('2down:bot', saved);
    },
    JSON.stringify({ version: 2, game }),
  );
}
