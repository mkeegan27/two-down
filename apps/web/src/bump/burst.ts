/**
 * The burst after a fist bump: each player has been holding the letters of
 * the other's word all game, and the bump sends them home. Both phones work
 * out every tile's flight from the same numbers and a shared clock, so a tile
 * leaves one screen as it reaches the other. Nothing here is random: a tile's
 * numbers come from its place in the word.
 *
 * `x` runs across both screens, in CSS px from the edge where they meet;
 * `y` is up and down from the middle of the screen.
 */

export interface Spot {
  x: number;
  y: number;
  angle: number;
  /** 1 on the table, more in the air. */
  lift: number;
}

export interface Screens {
  left: number;
  right: number;
}

export const FLIGHT_MS = 780;
const STAGGER_MS = 34;
/** The last stretch of a landing: a small bounce as the block hits the table. */
const SETTLE_MS = 170;
export const TILE_GAP = 6;

export const burstMs = (letters: number) => FLIGHT_MS + (letters - 1) * STAGGER_MS + SETTLE_MS;

/** A number from 0 to 1 that looks picked by chance, and is the same on both phones. */
const scatter = (seed: number) => {
  const n = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return n - Math.floor(n);
};

/** One size on both phones, so tiles don't change as they cross. */
export function tileSize(letters: number, { left, right }: Screens): number {
  return Math.min(46, Math.floor((Math.min(left, right) - 32 + TILE_GAP) / letters) - TILE_GAP);
}

/** Loose on the table of the phone that held them, leaning toward the other. */
export function looseSpot(i: number, letters: number, from: 'left' | 'right', s: Screens): Spot {
  const out = from === 'left' ? -1 : 1;
  const size = tileSize(letters, s);
  const rows = 3;
  const cols = Math.ceil(letters / rows);
  const step = size + 16;
  const col = Math.floor(i / rows);
  const row = i % rows;
  const middle = s[from] / 2;
  return {
    x: out * (middle + (col - (cols - 1) / 2) * step + (scatter(i + 1) - 0.5) * 14),
    y: (row - 1) * step + (scatter(i + 40) - 0.5) * 16,
    angle: (scatter(i + 80) - 0.5) * 34,
    lift: 1,
  };
}

/** In its place in the solved word, on the phone of the player who solved it. */
export function homeSpot(i: number, letters: number, to: 'left' | 'right', s: Screens): Spot {
  const middle = ((to === 'left' ? -1 : 1) * s[to]) / 2;
  const step = tileSize(letters, s) + TILE_GAP;
  return { x: middle + (i - (letters - 1) / 2) * step, y: 0, angle: 0, lift: 1 };
}

/** Where tile `i` is, `ms` after the burst. */
export function flightAt(
  i: number,
  letters: number,
  from: 'left' | 'right',
  s: Screens,
  ms: number,
): Spot {
  const start = looseSpot(i, letters, from, s);
  const end = homeSpot(i, letters, from === 'left' ? 'right' : 'left', s);
  // Tiles nearest the other phone go first.
  const order = from === 'left' ? letters - 1 - i : i;
  const t = ms - order * STAGGER_MS;
  if (t <= 0) return start;
  if (t >= FLIGHT_MS) {
    const u = Math.min(1, (t - FLIGHT_MS) / SETTLE_MS);
    return { ...end, y: end.y - Math.sin(u * Math.PI) * 7 };
  }
  // Leaves fast and lands fast, hanging a little in between, so the burst has a middle to see.
  const u = t / FLIGHT_MS;
  const away = Math.sign(end.x);
  const high = (scatter(i + (from === 'left' ? 7 : 23)) - 0.5) * 2;
  // The bump knocks each tile back first, then up or down on a wide arc.
  const c1 = { x: start.x - away * 50, y: start.y + high * 330 };
  const c2 = { x: end.x * 1.1, y: end.y + high * 300 };
  const at = (a: number, b: number, c: number, d: number) =>
    (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u ** 2 * c + u ** 3 * d;
  const spins = high > 0 ? 360 : -360;
  return {
    x: at(start.x, c1.x, c2.x, end.x),
    y: at(start.y, c1.y, c2.y, end.y),
    angle: start.angle * (1 - u) + spins * u,
    lift: 1 + Math.sin(u * Math.PI) * 0.45,
  };
}
