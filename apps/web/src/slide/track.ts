/**
 * Where a row of tiles is on its way between two phones. Both phones work it
 * out from the same few numbers and a shared clock, so a tile half off one
 * screen is half onto the other.
 *
 * Positions are in CSS px from the middle of the sender's screen to the
 * middle of the row, right being positive. Phones draw a CSS px at close to
 * the same real size, so one number works for both.
 */

/** From one screen's glass to the next: two phone edges, and a little for cases. */
export const GAP = 48;

export type Motion =
  | { kind: 'rest'; s: number }
  /** Under the sender's finger: where it was at `at`, and how fast it was going (px per ms). */
  | { kind: 'held'; s: number; v: number; at: number }
  /** Let go: gliding to `to` and slowing to a stop, over `ms`. */
  | { kind: 'glide'; from: number; to: number; v: number; at: number; ms: number };

/** How far past its last known spot a held row may be guessed, in ms. */
const MAX_GUESS_MS = 120;

export function positionAt(motion: Motion, now: number): number {
  if (motion.kind === 'rest') return motion.s;
  if (motion.kind === 'held') {
    return motion.s + motion.v * Math.min(MAX_GUESS_MS, Math.max(0, now - motion.at));
  }
  const { from, to, v, at, ms } = motion;
  const u = Math.min(1, Math.max(0, (now - at) / ms));
  // Sets off at the finger's speed and ends at a standstill (a cubic Hermite curve).
  return (
    (2 * u ** 3 - 3 * u ** 2 + 1) * from +
    (u ** 3 - 2 * u ** 2 + u) * v * ms +
    (3 * u ** 2 - 2 * u ** 3) * to
  );
}

/** How far apart the middles of two screens are, side by side. */
export const apart = (mine: number, theirs: number) => mine / 2 + GAP + theirs / 2;

/**
 * What a row does when it's let go: carries on to the other phone if it was
 * pushed far enough or flicked, or slides back to the middle.
 */
export function letGo(
  s: number,
  v: number,
  screens: { mine: number; theirs: number },
  at: number,
): Extract<Motion, { kind: 'glide' }> {
  const flicked = Math.abs(v) > 0.3;
  const side = Math.sign(flicked ? v : s);
  const across = side === Math.sign(s) && (flicked || Math.abs(s) > screens.mine * 0.25);
  const to = across ? side * apart(screens.mine, screens.theirs) : 0;
  const left = Math.abs(to - s);
  const speed = Math.abs(v);
  const ms = across ? Math.min(1100, Math.max(550, speed ? (2 * left) / speed : 1100)) : 320;
  // Any faster than this and it would run past the end and come back.
  const most = (3 * left) / ms;
  const towards = Math.sign(v) === Math.sign(to - s);
  return {
    kind: 'glide',
    from: s,
    to,
    v: towards ? Math.sign(v) * Math.min(speed, most) : 0,
    at,
    ms,
  };
}

/** The same spot, measured from the middle of the receiver's screen. */
export const onReceiver = (s: number, screens: { mine: number; theirs: number }) =>
  s - (s < 0 ? -1 : 1) * apart(screens.mine, screens.theirs);

/** The size both phones draw a word's tiles, so they don't change on the way. */
export function tileSize(letters: number, screens: { mine: number; theirs: number }): number {
  const room = Math.min(screens.mine, screens.theirs) - 32 + TILE_GAP;
  return Math.min(52, Math.floor(room / letters) - TILE_GAP);
}
export const TILE_GAP = 6;
