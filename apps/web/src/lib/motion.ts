/**
 * Tile motion, for any game: a key flying into its line as a tile, flying back
 * as a key on delete, straightening when played, a shake when refused, and a
 * partner's move coming across the table.
 *
 * It finds things by marks a screen puts on them, never by a game's own class
 * names. A line of tiles is a row, or in a grid, the cells a word runs through.
 *
 *   data-typing    the line the keys type into: on the row that holds its tiles,
 *                  or on each `Tile` of it in a grid, leaving out any the player
 *                  didn't type
 *   data-line      a button that points the keys at a line (`hardware-keys.ts`,
 *                  `knocking.ts`)
 *   data-keys      "live" on the keyboard in use, which `Keyboards` does itself
 *   data-glides    moves up or down to its new place when a move changes the board
 *   data-table     a part of the table, which gives when a heavy move lands
 *   data-jumps     holds tiles that jump at a knock and a heavy move, or with
 *                  "hit", only at a heavy move
 *   data-coming    the blank blocks a partner has down so far: a row, or each `Tile`
 *   data-row       a played hint, by number, for letters to lift out of (`liftUp`)
 *   data-from      a tile whose letter comes out of the hint with that number: by
 *                  default the tile at its own place in its row, or the one numbered
 *                  `data-nth`. A chip, with no spot of its own yet, says `data-col`
 *   data-stacked   an open slot with the letter that will cover it on top (`openHint`)
 *   data-sends     holds tiles that go off with an invite (`sendOff`)
 *
 * These work on the DOM directly, with the browser's own animations, so the
 * game state never waits on them except where a move would otherwise leave
 * the screen mid-motion. With Reduce Motion on, nothing moves.
 */

import { openSides } from './open-sides';
import { playLetters } from './sound';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export function reducedMotion(): boolean {
  if (typeof matchMedia === 'undefined') return true;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function liveKeys(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-keys="live"]');
}

/** Tiles in a line: everything in a row, or the cells of a grid that a word runs through. */
export type Line = Element | readonly Element[];

const isGrid = (line: Line): line is readonly Element[] => Array.isArray(line);

function tilesIn(line: Line | null | undefined): HTMLElement[] {
  if (!line) return [];
  return Array.from(isGrid(line) ? line : line.children).filter(
    (t): t is HTMLElement => t instanceof HTMLElement,
  );
}

/** The line the keys are typing into. */
function typingLine(): Line | null {
  const marked = Array.from(document.querySelectorAll('[data-typing]'));
  const [first] = marked;
  if (!first) return null;
  return first.classList.contains('tile') ? marked : first;
}

/** The tiles in a line that have a letter on them. */
const lettered = (line: Line | null) => tilesIn(line).filter((t) => !!t.textContent);

/** Moves a line as one: its row, or in a grid, each tile on top of how it's lying. */
function moveLine(line: Line, frames: Keyframe[], timing: KeyframeAnimationOptions): Animation[] {
  if (!isGrid(line)) return [line.animate(frames, timing)];
  return line.map((tile) => tile.animate(frames, { ...timing, composite: 'add' }));
}

/** A key on the board in use, by letter, or by its spot in the hand. */
export function findKey(letter: string, slot?: number): HTMLElement | null {
  if (reducedMotion()) return null;
  const keys = liveKeys();
  if (!keys) return null;
  if (slot !== undefined) {
    const el = keys.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    if (el) return el;
  }
  return keys.querySelector<HTMLElement>(`[data-key="${letter.toLowerCase()}"]`);
}

/**
 * How a block looks and where it is at this moment, mid-motion or not:
 * enough to redraw it as something else, and turn one into the other.
 */
interface Pose {
  x: number;
  y: number;
  angle: number;
  look: {
    width: string;
    height: string;
    fontSize: string;
    borderRadius: string;
    backgroundColor: string;
    color: string;
    boxShadow: string;
    opacity: string;
  };
}

function poseOf(el: HTMLElement): Pose {
  const css = getComputedStyle(el);
  // Turned or scaled, a block's middle stays put; its corners don't.
  const box = el.getBoundingClientRect();
  const m = new DOMMatrixReadOnly(css.transform);
  const shadow = css.boxShadow;
  const none = '0 0 0 0 transparent';
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    angle: (Math.atan2(m.b, m.a) * 180) / Math.PI,
    look: {
      width: css.width,
      height: css.height,
      fontSize: css.fontSize,
      borderRadius: css.borderRadius,
      backgroundColor: css.backgroundColor,
      color: css.color,
      // A tile's side is an outer shadow and a key's an inner one. Give both
      // kinds to each, so one melts into the other instead of switching.
      boxShadow: shadow.includes('inset')
        ? `${none}, ${shadow}`
        : `${shadow === 'none' ? none : shadow}, inset ${none}`,
      opacity: css.opacity,
    },
  };
}

function frame({ x, y, look }: Pose, angle: number): Keyframe {
  return {
    ...look,
    transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${angle}deg)`,
  };
}

/** A block in the air. */
interface Flight {
  ghost: HTMLElement;
  /** Ends it here: the ghost goes, and what it stood in for shows again. */
  end: () => void;
  done: Promise<unknown>;
}

/** Blocks on their way to the row, by the tile each will become. */
const landing = new Map<HTMLElement, Flight>();
/** Blocks on their way back to the keys. */
const leaving = new Set<Flight>();

/**
 * Flies a copy of `letter`'s block through `frames`, above everything on the
 * page, while `hidden` (the real one, waiting at the other end) stays unseen.
 * Unseen, but still there: a key can be tapped again before its tile is back.
 */
function fly(
  letter: string,
  frames: Keyframe[],
  timing: KeyframeAnimationOptions,
  hidden: HTMLElement | null,
  hiddenLook: Keyframe,
): Flight {
  const ghost = document.createElement('span');
  ghost.className = 'tile-flying';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.textContent = letter;
  document.body.append(ghost);
  const cover = hidden?.animate([hiddenLook, hiddenLook], { duration: 60_000 });
  const flight = ghost.animate(frames, { ...timing, fill: 'both' });
  const end = () => {
    ghost.remove();
    cover?.cancel();
    flight.cancel();
  };
  return { ghost, end, done: flight.finished.then(end, end) };
}

/** Puts every block in the air where it was going, before the board moves under it. */
export function endFlights(): void {
  for (const f of [...landing.values(), ...leaving]) f.end();
  landing.clear();
  leaving.clear();
}

let origin: Pose | null = null;

/** Notes where the next placed tile comes from: the key just pressed. */
export function launchFrom(key: HTMLElement | null): void {
  endNudge();
  origin = key && !reducedMotion() ? poseOf(key) : null;
}

/**
 * Called by the row once a placed tile is in the DOM: it flies in from the
 * key, turning from key to tile on the way, lands straight, then tips askew
 * like a block set down by hand.
 */
export function land(tile: HTMLElement): void {
  const from = origin;
  origin = null;
  if (!from) return;
  landing.get(tile)?.end();
  const to = poseOf(tile);
  const flight = fly(
    tile.textContent,
    [frame(from, 0), { ...frame(to, 0), offset: 0.72 }, frame(to, to.angle)],
    { duration: 340, easing: EASE },
    tile,
    { opacity: 0 },
  );
  landing.set(tile, flight);
  void flight.done.then(() => {
    if (landing.get(tile) === flight) landing.delete(tile);
  });
}

/**
 * Before a delete: a copy of the last tile in the row flies back to where it
 * came from once the key is there again, while the row drops the original.
 */
export function sendBack(letter: string | undefined, slot?: number): void {
  if (letter) sendAllBack([{ letter, slot }]);
}

/**
 * Before a clear: the same, for the last `items.length` tiles in the row,
 * each home to its own key, the rightmost first. Each turns back into its key
 * on the way, so nothing changes size or color once it's there.
 */
export function sendAllBack(items: readonly { letter: string; slot?: number | undefined }[]): void {
  endNudge();
  if (!items.length || reducedMotion()) return;
  const typed = lettered(typingLine());
  const starts = typed.slice(-items.length).map((tile) => {
    // Taken back before it landed: it turns around where it is.
    const flight = landing.get(tile);
    const pose = poseOf(flight?.ghost ?? tile);
    flight?.end();
    landing.delete(tile);
    return pose;
  });
  // The keys are back after the next render, which comes before the next frame.
  requestAnimationFrame(() => {
    starts.forEach((from, i) => {
      const item = items[i];
      const key = item ? findKey(item.letter, item.slot) : null;
      if (!item || !key) return;
      const flight = fly(
        item.letter.toUpperCase(),
        [frame(from, from.angle), frame(poseOf(key), 0)],
        {
          duration: 280,
          // Lifts off gently; the last stretch is a glide.
          easing: 'cubic-bezier(0.35, 0.1, 0.2, 1)',
          delay: (starts.length - 1 - i) * 35,
        },
        // A hand tile leaves its gap showing until it's home. A to Z keys never go anywhere.
        item.slot === undefined ? null : key,
        {
          backgroundColor: 'transparent',
          backgroundImage: 'none',
          textShadow: 'none',
          boxShadow: 'none',
          color: 'transparent',
          outline: '1px dashed var(--slot-line, var(--tile-empty))',
          outlineOffset: '-1px',
        },
      );
      leaving.add(flight);
      void flight.done.then(() => leaving.delete(flight));
    });
  });
}

/**
 * On play: the row's tiles turn straight one by one, left to right. Resolves
 * once the last one is down, so the screen can move on.
 */
export async function straighten(solved = false): Promise<void> {
  if (reducedMotion()) return;
  const line = typingLine();
  if (!line) return;
  // Played as the last letter was still on its way: let it land first.
  await Promise.all(Array.from(landing.values(), (f) => f.done));
  const tiles = lettered(line);
  // A right guess goes green as each tile settles, and stays green.
  const green = solved ? greenLook() : {};
  const moves = tiles.map((tile, i) =>
    tile.animate(
      [
        { transform: 'translateY(-3px) rotate(0deg)', offset: 0.5 },
        { ...green, transform: 'none' },
      ],
      // With no start given, each sets off from however it's lying.
      { duration: 220, delay: i * 70, easing: EASE, fill: 'forwards' },
    ),
  );
  await Promise.allSettled(moves.map((m) => m.finished));
}

/** Taps along the played row, one tile at a time, until the returned function is called. */
export function tapAlong(): (() => void) | undefined {
  const line = typingLine();
  if (!line || reducedMotion()) return undefined;
  const tiles = lettered(line);
  const step = 150;
  // A pause of two tiles before it starts over.
  const duration = (tiles.length + 2) * step;
  const up = Math.min(1, (2 * step) / duration);
  const taps = tiles.map((tile, i) =>
    tile.animate(
      [
        { translate: '0 0', easing: EASE },
        { translate: '0 -7px', offset: up / 2, easing: 'ease-in' },
        { translate: '0 0', offset: up },
        { translate: '0 0' },
      ],
      { duration, delay: i * step, iterations: Infinity },
    ),
  );
  return () => {
    for (const a of taps) a.cancel();
  };
}

/** Tips a straightened row back askew, after the move was refused. */
function unstraighten(line: Line): void {
  for (const tile of tilesIn(line)) {
    const straight = tile.getAnimations();
    if (!straight.length) continue;
    const { transform } = getComputedStyle(tile);
    for (const a of straight) a.cancel();
    // With no end given, it ends as the tile rests.
    if (!reducedMotion()) tile.animate([{ transform }], { duration: 220, easing: EASE });
  }
}

/** A refused move: the row shakes no, and its tiles stay where they were. */
export function shake(): void {
  const line = typingLine();
  if (!line) return;
  // A letter still on its way would miss a row that's moving.
  endFlights();
  unstraighten(line);
  if (reducedMotion()) return;
  shakeNo(line);
}

let nudging: Animation[] = [];

/**
 * A letter that isn't in the hand: the row gives a small shake, less than a
 * refused move's. With Reduce Motion on, it dims for a moment instead.
 */
export function nudge(): void {
  const line = typingLine();
  if (!line) return;
  endNudge();
  nudging = reducedMotion()
    ? (isGrid(line) ? line : [line]).map((el) =>
        el.animate([{ opacity: 0.5 }, { opacity: 0.5 }], { duration: 200 }),
      )
    : moveLine(
        line,
        [
          { transform: 'none' },
          { transform: 'translateX(-4px)' },
          { transform: 'translateX(3px)' },
          { transform: 'translateX(-1px)' },
          { transform: 'none' },
        ],
        { duration: 240, easing: 'ease-out' },
      );
}

/** Puts the row back where it rests, before anything measures it. */
function endNudge(): void {
  for (const a of nudging) a.cancel();
  nudging = [];
}

function shakeNo(line: Line, delay = 0): Animation[] {
  return moveLine(
    line,
    [
      { transform: 'none' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(5px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' },
      { transform: 'none' },
    ],
    { duration: 360, delay, easing: 'ease-out' },
  );
}

/** Where the turn screen's words were, the tiles being played and the keys' colors, before a move changes them. */
let board: {
  tops: Map<HTMLElement, number>;
  played: Pose[];
  /** The partner's blocks that were down, letters unseen. */
  blocks: { tile: HTMLElement; pose: Pose }[];
  keys: Map<HTMLElement, Keyframe>;
} | null = null;
/** Words on their way to where a move put them. */
let gliding: Animation[] = [];

/** Before a move shows on the turn screen: notes where everything is. `mine` if this player made it. */
export function noteBoard(mine: boolean): void {
  board = null;
  endArrival();
  if (reducedMotion()) return;
  if (mine) endFlights();
  const parts = document.querySelectorAll<HTMLElement>('[data-glides]');
  board = {
    tops: new Map(Array.from(parts, (el) => [el, el.getBoundingClientRect().top])),
    played: lettered(mine ? typingLine() : null).map(poseOf),
    blocks: comingBlocks().map((tile) => ({
      tile,
      // One still on its way turns around where it is.
      pose: poseOf(incoming.get(tile)?.ghost ?? tile),
    })),
    keys: new Map(
      Array.from(liveKeys()?.querySelectorAll<HTMLElement>('[data-key]') ?? [], (key) => {
        const { backgroundColor, color, boxShadow } = getComputedStyle(key);
        return [key, { backgroundColor, color, boxShadow }];
      }),
    ),
  };
}

/** Whether a move has been noted and not shown yet. */
export function boardChanging(): boolean {
  return board !== null;
}

/** The turn screen is going, so there's no board to settle. */
export function forgetBoard(): void {
  board = null;
  endArrival();
  for (const f of incoming.values()) f.end();
  incoming.clear();
}

/** Whether the move being shown is this player's own, so its tiles come from the row they were in. */
export function playedHere(): boolean {
  return !!board?.played.length;
}

const GLIDE = { duration: 320, easing: EASE };

/**
 * After a move shows: the words glide to where it leaves them, and the tiles
 * this player just played go from the line they were typed in to `landed`,
 * the line they are now. With `hop`, they do a little wave once they're there.
 */
export function settleBoard(landed: Line | null, hop = false): void {
  const from = board;
  board = null;
  if (!from) return;
  settleBlocks(from.blocks);
  for (const a of gliding) a.cancel();
  gliding = [];
  const moved = new Map<Element, number>();
  for (const [el, top] of from.tops) {
    if (!el.isConnected) continue;
    // A row moves with its panel, so it only makes up its own difference.
    const carried = moved.get(el.parentElement ?? el) ?? 0;
    const dy = top - el.getBoundingClientRect().top;
    moved.set(el, dy);
    if (Math.abs(dy - carried) >= 1) gliding.push(glideFrom(el, dy - carried));
  }
  if (!landed) return;
  const trips = tilesIn(landed).flatMap((tile, i) => {
    const start = from.played[i];
    if (!start) return [];
    const css = getComputedStyle(tile);
    const width = parseFloat(css.width);
    const height = parseFloat(css.height);
    const b = tile.getBoundingClientRect();
    // Its panel is gliding by now, from where it was, and takes the tile along.
    const dx = start.x - (b.left + b.width / 2);
    const dy = start.y - (b.top + b.height / 2);
    const { backgroundColor, color } = start.look;
    return tile.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${parseFloat(start.look.width) / width}, ${parseFloat(start.look.height) / height})`,
          backgroundColor,
          color,
          zIndex: 1,
        },
        { transform: 'none', zIndex: 1 },
      ],
      { ...GLIDE, delay: i * 12, fill: 'backwards' },
    );
  });
  if (hop) {
    void Promise.all(trips.map((t) => t.finished)).then(
      () => wave(landed),
      () => undefined,
    );
  }
}

function glideFrom(el: HTMLElement, dy: number): Animation {
  return el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], GLIDE);
}

/** A solved word: its tiles hop in a wave. */
export async function wave(row: Line | null = typingLine()): Promise<void> {
  if (!row || reducedMotion()) return;
  const hops = tilesIn(row).map((tile, i) =>
    tile.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(-10px)', offset: 0.4 },
        { transform: 'none' },
      ],
      { duration: 380, delay: i * 70, easing: 'ease-in-out', fill: 'backwards' },
    ),
  );
  await Promise.allSettled(hops.map((h) => h.finished));
}

/** The look of a right-spot tile, read from the theme, for a tile turning green. */
function greenLook(): Keyframe {
  const root = getComputedStyle(document.documentElement);
  const v = (name: string) => root.getPropertyValue(name).trim();
  return {
    backgroundColor: v('--tile-right'),
    color: v('--tile-right-ink'),
    boxShadow: `0 ${v('--tile-depth')} 0 ${v('--tile-right-edge')}, var(--tile-cast), var(--tile-shine)`,
    borderColor: 'transparent',
  };
}

/** How long a letter takes to its spot, and how far apart they set off. */
const LIFT_MS = 480;
const LIFT_GAP = 80;

/**
 * Letters a new hint just placed: once its row is down, each lifts out of its
 * hint tile, which dips as it lets go, and slides up over the hints into its
 * spot in the word, or into the chips if its spot isn't known yet. `hints` is
 * what holds the hint rows, when that isn't the word's own panel. With
 * `thrown`, the hit throws the ones it placed up into the word, and the chips
 * follow. With sound on, each letter plays its note as it gets to its spot.
 */
export function liftUp(
  panel: HTMLElement,
  after: number,
  { hints = panel, thrown = false }: { hints?: Element | undefined; thrown?: boolean } = {},
): void {
  // In the order the hint spells them, left to right.
  const risen = Array.from(panel.querySelectorAll<HTMLElement>('[data-from]'), (tile) => ({
    tile,
    row: Number(tile.dataset.from),
    col:
      tile.dataset.col !== undefined
        ? Number(tile.dataset.col)
        : tile.dataset.nth !== undefined
          ? Number(tile.dataset.nth)
          : Array.prototype.indexOf.call(tile.parentElement?.children ?? [], tile),
    chip: tile.dataset.col !== undefined,
  })).sort(
    (x, y) => (thrown ? Number(x.chip) - Number(y.chip) : 0) || x.row - y.row || x.col - y.col,
  );
  const still = reducedMotion();
  const flight = thrown ? THROW_MS : LIFT_MS;
  playLetters(
    risen.flatMap(({ tile, chip }, n) =>
      // Chips are for letters with no spot yet.
      chip
        ? []
        : [{ letter: tile.textContent, at: still ? n * 130 : after + n * LIFT_GAP + flight }],
    ),
  );
  if (still) return;
  risen.forEach(({ tile, row, col, chip }, n) => {
    const source = hints
      .querySelector(`[data-row="${row}"]`)
      ?.querySelectorAll<HTMLElement>('.tile')[col];
    if (!source) return;
    const a = restingBox(source);
    const b = tile.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    const lifted =
      '0 var(--tile-depth) 0 var(--edge), var(--tile-cast), var(--tile-shine), 0 10px 10px rgb(0 0 0 / 20%)';
    const k = a.width / b.width;
    const delay = after + n * LIFT_GAP;
    if (thrown && !chip) {
      throwUp(tile, { dx, dy, k }, n % 2 ? 1 : -1, delay);
      markSpot(tile, delay);
      return;
    }
    // It starts inside its hint tile, which is shorter, and grows as it comes
    // up: at full size, it stands on the hint's bottom edge, clear of the row below.
    const x = dx + (a.width - b.width) / 2;
    const inside = `translate(${x}px, ${dy + (a.height - b.height) / 2}px) scale(${Math.min(a.width / b.width, a.height / b.height)})`;
    const full = Math.max(k, 1) * 1.05;
    const above = dy + a.height - (b.height * (1 + full)) / 2 - 4;
    // Over the hints and the word all the way.
    const zIndex = 3;
    tile.animate(
      [
        { transform: inside, zIndex, visibility: 'hidden' },
        { transform: inside, zIndex, visibility: 'visible', offset: 0.01 },
        {
          transform: `translate(${x}px, ${above}px) scale(${full})`,
          boxShadow: lifted,
          zIndex,
          offset: 0.25,
        },
        { transform: 'translateY(-5px) scale(1.05)', boxShadow: lifted, zIndex, offset: 0.8 },
        { transform: 'none', zIndex },
      ],
      { duration: LIFT_MS, delay, easing: 'ease-in-out', fill: 'backwards' },
    );
    // Its spot in the word stays marked until it gets there. Chips have none.
    if (!chip) markSpot(tile, delay);
    // The hint tile gives a little as its letter is pulled off it.
    source.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(2px) scale(0.94)', offset: 0.4 },
        { transform: 'none' },
      ],
      { duration: 220, delay, easing: 'ease-out' },
    );
  });
}

/** Shows a tile as an open spot for `ms`, until its letter sets off for it. */
function markSpot(tile: HTMLElement, ms: number): void {
  const slot = {
    ...NO_TILE,
    color: 'transparent',
    transform: 'none',
    visibility: 'visible',
    // Under whatever is hanging over it.
    zIndex: 'auto',
  };
  tile.animate([slot, slot], { duration: ms });
}

/** Where a tile is once it's at rest, whatever is moving it now. */
function restingBox(el: HTMLElement): { left: number; top: number; width: number; height: number } {
  const css = getComputedStyle(el);
  const box = el.getBoundingClientRect();
  // Turned or scaled, a block's middle stays put.
  const m = new DOMMatrixReadOnly(css.transform);
  const width = parseFloat(css.width);
  const height = parseFloat(css.height);
  return {
    left: box.left + box.width / 2 - m.e - width / 2,
    top: box.top + box.height / 2 - m.f - height / 2,
    width,
    height,
  };
}

const THROW_MS = 400;

/** A letter thrown off its hint by the hit: it goes up in an arc, spinning a little, and smacks into its spot. */
function throwUp(
  tile: HTMLElement,
  { dx, dy, k }: { dx: number; dy: number; k: number },
  way: 1 | -1,
  delay: number,
): void {
  const whole = THROW_MS + 200;
  // Drawn from its middle, so it spins in place.
  const { width, height } = tile.getBoundingClientRect();
  const x = dx - (width * (1 - k)) / 2;
  const y = dy - (height * (1 - k)) / 2;
  const steps = 8;
  const arc = Array.from({ length: steps + 1 }, (_, i): Keyframe => {
    const p = i / steps;
    const up = 62 * 4 * p * (1 - p);
    return {
      transform: `translate(${x * (1 - p)}px, ${y * (1 - p) - up}px) rotate(${way * 32 * Math.sin(p * Math.PI)}deg) scale(${k + (1 - k) * p})`,
      zIndex: 3,
      offset: (p * THROW_MS) / whole,
    };
  });
  tile.animate(
    [
      { ...arc[0], visibility: 'hidden' },
      { ...arc[0], visibility: 'visible', offset: 0.001 },
      ...arc.slice(1),
      { transform: 'translateY(2px) scale(1.12, 0.82)', offset: (THROW_MS + 50) / whole },
      { transform: 'scale(0.97, 1.05)', offset: (THROW_MS + 120) / whole },
      { transform: 'none' },
    ],
    { duration: whole, delay, fill: 'backwards' },
  );
}

/** What shows in a tile's place until your partner's block lands there. */
export type Spot = 'nothing' | 'slot' | 'pinned';

/** A plain block, as every tile is until it's played. */
const PLAIN = {
  backgroundColor: 'var(--color-surface)',
  color: 'var(--color-ink)',
  boxShadow: '0 var(--tile-depth) 0 var(--tile-edge), var(--tile-cast), var(--tile-shine)',
  borderColor: 'transparent',
  // A wrong guess is struck through once it's been shaken.
  textDecorationColor: 'transparent',
};

const NO_TILE = {
  backgroundColor: 'var(--well, transparent)',
  backgroundImage: 'none',
  textShadow: 'none',
  boxShadow: 'var(--well-in, none)',
  outline: 'var(--tile-border) dashed var(--slot-line, var(--tile-empty))',
  outlineOffset: 'calc(-1 * var(--tile-border))',
};

function spotLook(spot: Spot): Keyframe {
  if (spot === 'nothing') return { opacity: 0 };
  if (spot === 'pinned') return { ...greenLook(), transform: 'none' };
  return { ...NO_TILE, color: 'var(--tile-ghost-ink)', transform: 'none' };
}

/** Blocks on their way across, from your partner or to a friend, and what each does once it's down. */
let arriving: { flights: Flight[]; settling: Animation[] } | null = null;
/** Blocks coming over while your partner is still spelling, by the tile each will be. */
const incoming = new Map<HTMLElement, Flight>();

function endArrival(): void {
  const now = arriving;
  arriving = null;
  for (const f of now?.flights ?? []) f.end();
  for (const a of now?.settling ?? []) a.cancel();
}

const FLIGHT_MS = 440;

/** A spot on the page, rather than the screen, so scrolling carries what's there along. */
const onPage = (x: number, y: number, rest: string) =>
  `translate(${x + window.scrollX}px, ${y + window.scrollY}px) translate(-50%, -50%) ${rest}`;

/** Where a block for `pose` comes over the top of the screen, a little nearer the middle. */
const overTheTop = ({ x, look }: Pose, angle: number) =>
  onPage(
    x + (window.innerWidth / 2 - x) * 0.35,
    -parseFloat(look.height),
    `scale(1.2) rotate(${angle * 3}deg)`,
  );

const LIFTED = { ...PLAIN, boxShadow: `${PLAIN.boxShadow}, 0 14px 12px rgb(0 0 0 / 18%)` };
const RESTING = { ...PLAIN, boxShadow: `${PLAIN.boxShadow}, 0 0 0 transparent` };

function flyOverPage(...[letter, frames, timing, hidden, look]: Parameters<typeof fly>): Flight {
  const flight = fly(letter, frames, timing, hidden, look);
  flight.ghost.classList.add('tile-flying--page');
  return flight;
}

/** One plain block comes over the top of the screen and is set down, askew, where `tile` is. */
function bringOver(tile: HTMLElement, to: Pose, angle: number, delay: number, spot: Spot): Flight {
  const { x, y, look } = to;
  return flyOverPage(
    tile.textContent,
    [
      {
        ...look,
        ...LIFTED,
        transform: overTheTop(to, angle),
        easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)',
      },
      {
        ...look,
        ...LIFTED,
        transform: onPage(x, y - 12, `scale(1.12) rotate(${angle}deg)`),
        offset: 0.68,
        easing: 'ease-in',
      },
      {
        ...look,
        ...RESTING,
        transform: onPage(x, y + 2, `scale(1.05, 0.92) rotate(${angle}deg)`),
        offset: 0.84,
        easing: 'ease-out',
      },
      { ...look, ...RESTING, transform: onPage(x, y, `rotate(${angle}deg)`) },
    ],
    { duration: FLIGHT_MS, delay },
    tile,
    spotLook(spot),
  );
}

/** The blocks your partner has down so far. */
function comingBlocks(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[data-coming].tile, [data-coming] .tile'),
  );
}

/** After your partner puts a letter down or takes one back: its block comes over, or goes back. */
function settleBlocks(was: { tile: HTMLElement; pose: Pose }[]): void {
  const now = comingBlocks();
  const had = new Set(was.map((b) => b.tile));
  now
    .filter((tile) => !had.has(tile))
    .forEach((tile, i) => {
      const to = poseOf(tile);
      const flight = bringOver(tile, to, to.angle, i * 60, 'nothing');
      incoming.set(tile, flight);
      void flight.done.then(() => {
        if (incoming.get(tile) === flight) incoming.delete(tile);
      });
    });
  was
    .filter(({ tile }) => !tile.isConnected)
    .reverse()
    .forEach(({ tile, pose }, i) => {
      incoming.get(tile)?.end();
      incoming.delete(tile);
      const { x, y, angle, look } = pose;
      flyOverPage(
        '',
        [
          { ...look, ...RESTING, transform: onPage(x, y, `rotate(${angle}deg)`) },
          {
            ...look,
            ...LIFTED,
            transform: onPage(x, y - 10, `scale(1.1) rotate(${angle}deg)`),
            offset: 0.25,
            easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
          },
          { ...look, ...LIFTED, transform: overTheTop(pose, angle) },
        ],
        { duration: 340, delay: i * 35 },
        null,
        {},
      );
    });
}

/** What a move does as it lands. */
interface Landing {
  /** What shows in each spot until then. */
  spots?: (i: number) => Spot;
  /** A guess that isn't it: it's shaken before it's struck through. */
  wrong?: boolean;
  /** The game's last guess, with the celebration close behind. */
  quick?: boolean;
}

/**
 * Your partner's move, landing while you watch. If you saw them spell it, their
 * blank blocks are already down: each turns straight and pops off its letter.
 * Otherwise the letters come over the top of the screen, as if from across the
 * table, plain and askew, then turn straight and take on their colors.
 * Returns how long until the last one is down, in ms.
 *
 * It's only for show: the move is already played, and nothing waits for this.
 */
export function comeAcross(row: Line | null | undefined, landing: Landing = {}): number {
  if (!row || reducedMotion()) return 0;
  endArrival();
  const tiles = tilesIn(row);
  // Where each rests, not where another entrance has it.
  for (const a of tiles.flatMap((t) => t.getAnimations())) a.cancel();
  const down = board?.blocks ?? [];
  if (board && down.length === tiles.length) {
    board.blocks = [];
    return uncover(row, tiles, down, landing);
  }
  return setAcross(row, tiles, landing);
}

/** Takes the blank blocks off the letters under them. */
function uncover(
  row: Line,
  tiles: HTMLElement[],
  blocks: { tile: HTMLElement; pose: Pose }[],
  { spots = () => 'nothing', wrong = false, quick = false }: Landing,
): number {
  const flights: Flight[] = [];
  const settling: Animation[] = [];
  const gap = quick ? 10 : Math.min(60, 360 / tiles.length);
  const turn = quick ? 40 : 200;
  const pop = quick ? 150 : 300;
  let last = 0;
  tiles.forEach((tile, i) => {
    const block = blocks[i];
    if (!block) return;
    incoming.get(block.tile)?.end();
    incoming.delete(block.tile);
    const to = poseOf(tile);
    const { pose } = block;
    const { angle } = pose;
    // A right guess first moves up into the word.
    const far = Math.hypot(to.x - pose.x, to.y - pose.y) > 2;
    const glide = far ? (quick ? 160 : 280) : 0;
    const wait = glide + i * gap;
    const open = wait + turn;
    last = open;
    const whole = open + pop;
    const { width, height, borderRadius } = to.look;
    const there = { ...pose.look, ...RESTING, width, height, borderRadius };
    flights.push(
      flyOverPage(
        '',
        [
          {
            ...pose.look,
            ...RESTING,
            transform: onPage(pose.x, pose.y, `rotate(${angle}deg)`),
            easing: EASE,
          },
          {
            ...there,
            transform: onPage(to.x, to.y, `rotate(${angle}deg)`),
            offset: glide / whole,
          },
          {
            ...there,
            transform: onPage(to.x, to.y, `rotate(${angle}deg)`),
            offset: wait / whole,
            easing: EASE,
          },
          {
            ...there,
            transform: onPage(to.x, to.y, 'rotate(0deg)'),
            offset: (wait + turn * 0.75) / whole,
            easing: 'ease-in',
          },
          {
            ...there,
            transform: onPage(to.x, to.y + 2, 'scale(1.04, 0.93) rotate(0deg)'),
            offset: open / whole,
            easing: 'cubic-bezier(0.15, 0.7, 0.4, 1)',
          },
          { opacity: 1, offset: (open + pop / 2) / whole },
          {
            ...there,
            opacity: 0,
            transform: onPage(to.x, to.y - 30, `scale(0.9) rotate(${angle * -2.5}deg)`),
          },
        ],
        { duration: whole },
        null,
        {},
      ),
    );
    if (wrong) {
      const shaken = tiles.length * gap + turn + 420;
      settling.push(
        tile.animate([PLAIN, {}], { duration: 240, delay: shaken + i * 40, fill: 'backwards' }),
      );
    }
    // Out of sight until its block lets go: askew, the block doesn't hide the corners.
    const under = spotLook(spots(i));
    settling.push(tile.animate([under, under], { duration: open }));
  });
  if (wrong) settling.push(...shakeNo(row, last + 60));
  arriving = { flights, settling };
  return last + (wrong ? 700 : 180);
}

/**
 * How hard a hint that places this many letters lands: how high it goes first,
 * for how long it hangs there, how flat the hit squashes it, and how much that
 * shakes the table. Three come straight down. From four, the word hangs, then slams.
 */
function weight(placed: number) {
  if (placed <= 3) return { height: 40, hang: 0, flat: 0.84, power: 1.8 };
  return { height: 74, hang: 250, flat: 0.74, power: Math.min(4.4, 1.6 + placed * 0.4) };
}

/**
 * A hint that places several letters: the whole word goes up over its row,
 * slams down, and the blocks around it jump, all of it by `weight`. If you
 * watched your partner spell it, it's their blank blocks that rise and slam,
 * and the hit knocks them off the letters. Otherwise the word comes over the
 * top of the screen, `wait` ms from now. Returns how long until it hits, in ms.
 */
export function slam(row: Line | null | undefined, placed: number, wait = 0): number {
  if (!row || reducedMotion()) return 0;
  endArrival();
  const tiles = tilesIn(row);
  const rests = tiles.map(poseOf);
  const first = rests[0];
  const last = rests.at(-1);
  if (!first || !last) return 0;
  const blocks = board?.blocks.length === tiles.length ? board.blocks : null;
  if (board && blocks) board.blocks = [];

  const { height: high, hang, flat, power } = weight(placed);
  const up = 320;
  const drop = up + hang;
  const lands = drop + 40 + high;
  // It moves as one piece, over the middle of the screen and never wider than it.
  const mid = (first.x + last.x) / 2;
  // In a grid, a word can run down the screen too.
  const midY = (first.y + last.y) / 2;
  const open = openSides();
  const toMiddle = open.left + open.width / 2 - mid;
  const wide = last.x - first.x + parseFloat(first.look.width);
  const big = Math.max(1, Math.min(1.18, (open.width - 12) / wide));
  const held = ({ x, y }: Pose, up: number, scale: number, angle: number) => ({
    x: (x - mid) * (scale - 1) - (y - midY) * Math.sin((angle * Math.PI) / 180) + toMiddle,
    y: (y - midY) * (scale - 1) + (x - mid) * Math.sin((angle * Math.PI) / 180) - up,
    rest: `scale(${scale}) rotate(${angle}deg)`,
  });
  const hit = wait + lands;
  const whole = hit + 300;
  const at = (ms: number) => (wait + ms) / whole;
  const shade = '0 40px 14px rgb(0 0 0 / 20%)';
  const flights: Flight[] = [];
  const settling: Animation[] = [];

  tiles.forEach((tile, i) => {
    const to = rests[i];
    if (!to) return;
    const above = held(to, high, big, 0);
    // It winds up a little further as it hangs.
    const poised = hang ? held(to, high + 9, big, -1.8) : above;
    const landing: Keyframe[] = [
      {
        transform: `translateY(3px) scale(${1 + (1 - flat) / 2}, ${flat})`,
        offset: at(lands + 45),
      },
      { transform: 'translateY(-2px) scale(0.96, 1.07)', offset: at(lands + 150) },
      { transform: 'none' },
    ];
    const block = blocks?.[i];
    if (block) {
      incoming.get(block.tile)?.end();
      incoming.delete(block.tile);
      const { pose } = block;
      const { width, height, borderRadius } = to.look;
      const over = { ...pose.look, ...PLAIN, width, height, borderRadius };
      const lifted = { ...over, boxShadow: `${PLAIN.boxShadow}, ${shade}` };
      const resting = { ...over, ...RESTING };
      flights.push(
        flyOverPage(
          '',
          [
            {
              ...pose.look,
              ...RESTING,
              transform: onPage(pose.x, pose.y, `scale(1) rotate(${pose.angle}deg)`),
              easing: EASE,
            },
            {
              ...lifted,
              transform: onPage(to.x + above.x, to.y + above.y, above.rest),
              offset: up / whole,
              easing: 'ease-out',
            },
            {
              ...lifted,
              transform: onPage(to.x + poised.x, to.y + poised.y, poised.rest),
              offset: drop / whole,
              easing: 'ease-in',
            },
            {
              ...resting,
              opacity: 1,
              transform: onPage(to.x, to.y, 'scale(1) rotate(0deg)'),
              offset: lands / whole,
              easing: 'cubic-bezier(0.15, 0.7, 0.4, 1)',
            },
            {
              ...resting,
              opacity: 0,
              transform: onPage(to.x, to.y - 44, `scale(0.9) rotate(${i % 2 ? 14 : -14}deg)`),
            },
          ],
          { duration: whole },
          null,
          {},
        ),
      );
      const unseen = { opacity: 0 };
      settling.push(
        tile.animate([unseen, unseen], { duration: hit }),
        tile.animate([{ transform: 'none', offset: at(lands) }, ...landing], {
          duration: whole,
        }),
      );
      return;
    }
    const far = held(to, 300, big, -5);
    const lifted = {
      boxShadow: `0 var(--tile-depth) 0 var(--edge), var(--tile-cast), var(--tile-shine), ${shade}`,
      zIndex: 2,
    };
    const move = ({ x, y, rest }: typeof far) => `translate(${x}px, ${y}px) ${rest}`;
    settling.push(
      tile.animate(
        [
          { ...lifted, opacity: 0, transform: move(far), offset: 0 },
          {
            ...lifted,
            opacity: 0,
            transform: move(far),
            offset: at(0),
            easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
          },
          {
            ...lifted,
            opacity: 1,
            transform: move(above),
            offset: at(up),
            easing: 'ease-out',
          },
          { ...lifted, transform: move(poised), offset: at(drop), easing: 'ease-in' },
          {
            boxShadow:
              '0 var(--tile-depth) 0 var(--edge), var(--tile-cast), var(--tile-shine), 0 0 0 transparent',
            transform: 'translate(0px, 0px) scale(1) rotate(0deg)',
            zIndex: 2,
            offset: at(lands),
          },
          ...landing,
        ],
        { duration: whole },
      ),
    );
  });
  settling.push(...jolt({ x: mid, y: midY }, power, hit, tiles));
  arriving = { flights, settling };
  return hit;
}

/** How fast a block falls, in px a second, each second. */
const GRAVITY = 3400;

/**
 * Something hits the table at a point on the screen, `after` ms from now. The
 * blocks on the turn screen jump, the nearest first and highest, all but
 * `skip`. Uses `translate` and `rotate`, so it adds to whatever else moves them.
 */
function jolt(
  from: { x: number; y: number },
  power: number,
  after: number,
  skip: readonly Element[],
): Animation[] {
  const blocks = [
    ...document.querySelectorAll('[data-jumps] .tile, .back-block'),
    ...(liveKeys()?.querySelectorAll('.key') ?? []),
  ].filter((el) => !skip.includes(el));
  const jumps = blocks.flatMap((el, i) => {
    const b = el.getBoundingClientRect();
    const far = Math.hypot(b.left + b.width / 2 - from.x, b.top + b.height / 2 - from.y);
    const speed = (power * 105) / (1 + far / 230);
    if (speed < 34) return [];
    const height = speed ** 2 / (2 * GRAVITY);
    // Up and down, then a bounce a quarter as fast.
    const rise = (speed / GRAVITY) * 1000;
    const whole = rise * 2.5;
    const up = 'cubic-bezier(0.33, 0.67, 0.67, 1)';
    const down = 'cubic-bezier(0.33, 0, 0.67, 0.33)';
    return el.animate(
      [
        { translate: '0 0', rotate: '0deg', easing: up },
        {
          translate: `0 ${-height}px`,
          rotate: `${(i % 2 ? 1 : -1) * speed * 0.016}deg`,
          offset: 0.4,
          easing: down,
        },
        { translate: '0 0', rotate: '0deg', offset: 0.8, easing: up },
        { translate: `0 ${-height / 16}px`, offset: 0.9, easing: down },
        { translate: '0 0', rotate: '0deg' },
      ],
      { duration: whole, delay: after + far / 1.9 },
    );
  });
  // The table itself gives.
  const give = power * 0.8;
  const table = Array.from(document.querySelectorAll('[data-table]'), (panel) =>
    panel.animate(
      [
        { translate: '0 0', easing: 'ease-out' },
        { translate: `0 ${give}px`, offset: 0.25, easing: 'ease-in-out' },
        { translate: `0 ${-give / 4}px`, offset: 0.65, easing: 'ease-in-out' },
        { translate: '0 0' },
      ],
      { duration: 220, delay: after },
    ),
  );
  return [...jumps, ...table];
}

/** Brings the whole word over at once, letters showing. */
function setAcross(
  row: Line,
  tiles: HTMLElement[],
  { spots = () => 'nothing', wrong = false }: Landing,
): number {
  // A long word takes no longer to set down than a six-letter one.
  const gap = Math.min(110, 550 / Math.max(1, tiles.length - 1));
  const down = (tiles.length - 1) * gap + FLIGHT_MS;
  const turn = down + (wrong ? 380 : 120);
  const flights: Flight[] = [];
  const settling: Animation[] = [];
  tiles.forEach((tile, i) => {
    const to = poseOf(tile);
    const angle = i % 2 ? 2.5 : -3;
    settling.push(
      tile.animate(
        [
          { ...PLAIN, transform: `rotate(${angle}deg)` },
          { transform: 'translateY(-3px) rotate(0deg)', offset: 0.5 },
          { transform: 'none' },
        ],
        { duration: 240, delay: turn + i * 70, easing: EASE, fill: 'backwards' },
      ),
    );
    flights.push(bringOver(tile, to, angle, i * gap, spots(i)));
  });
  if (wrong) settling.push(...shakeNo(row, down + 60));
  arriving = { flights, settling };
  return turn + (tiles.length - 1) * 70 + 240;
}

/**
 * An invite, just opened: the hint comes over from whoever sent it, takes on
 * its colors, and the letters it pins lift out into the secret word above.
 */
export function openHint(panel: HTMLElement): void {
  if (reducedMotion()) return;
  const down = comeAcross(panel.querySelector('[data-row]'));
  liftUp(panel, down);
  // Each spot shows an open slot until its letter is there.
  for (const spot of panel.querySelectorAll('[data-stacked]')) {
    const [slot, letter] = spot.children;
    const shown = { visibility: 'visible' };
    const cover = slot?.animate([shown, shown], { duration: 60_000 });
    const lifts = letter?.getAnimations() ?? [];
    void Promise.allSettled(lifts.map((a) => a.finished)).then(() => cover?.cancel());
  }
  waitToBeSeen();
}

/**
 * An invite, just sent: a copy of each of the hint's tiles lifts off it and
 * goes over the top of the screen, the way it will come down on the friend's.
 */
export async function sendOff(): Promise<void> {
  if (reducedMotion()) return;
  // The page may still be opening, or behind the share sheet.
  await allStill();
  const tiles = document.querySelectorAll<HTMLElement>('[data-sends] .tile');
  if (!tiles.length) return;
  endArrival();
  const flights: Flight[] = [];
  const settling: Animation[] = [];
  tiles.forEach((tile, i) => {
    const pose = poseOf(tile);
    const { x, y, look } = pose;
    const angle = i % 2 ? 2.5 : -3;
    const delay = i * 70;
    const resting = { ...look, boxShadow: `${look.boxShadow}, 0 0 0 transparent` };
    const lifted = { ...look, boxShadow: `${look.boxShadow}, 0 14px 12px rgb(0 0 0 / 18%)` };
    flights.push(
      flyOverPage(
        tile.textContent,
        [
          { ...resting, transform: onPage(x, y, 'rotate(0deg)'), easing: EASE },
          {
            ...lifted,
            transform: onPage(x, y - 14, `scale(1.12) rotate(${angle}deg)`),
            offset: 0.35,
            easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
          },
          { ...lifted, transform: overTheTop(pose, angle) },
        ],
        { duration: 520, delay },
        null,
        {},
      ),
    );
    // The tile it came off gives a little.
    settling.push(
      tile.animate(
        [
          { transform: 'none' },
          { transform: 'translateY(2px) scale(0.94)', offset: 0.4 },
          { transform: 'none' },
        ],
        { duration: 260, delay, easing: 'ease-out' },
      ),
    );
  });
  arriving = { flights, settling };
}

/** Your partner solved their word while you watch: it lands, then does a little wave. */
export function solveAcross(row: Line | null, spots: (i: number) => Spot, quick: boolean): void {
  if (reducedMotion()) return;
  // With no blocks down to uncover, there isn't time to bring the game's last word over.
  if (quick && board?.blocks.length !== tilesIn(row).length) {
    void wave(row);
    return;
  }
  comeAcross(row, { spots, quick });
  if (quick) return;
  const now = arriving;
  void Promise.all(now?.settling.map((a) => a.finished) ?? []).then(
    () => wave(row),
    () => undefined,
  );
}

const JOSTLE_PX = 5;

/**
 * A knock on the table, at a spot on the screen in percent: the tiles in both
 * words give a little jump, the nearest first and highest. The keys stay
 * still, so it never costs anyone a letter. It moves tiles on top of whatever
 * else they're doing, so one still flying in lands where it should, and quick
 * knocks build on each other instead of starting the jump over.
 */
export function jostle(x: number, y: number, strength = 1): void {
  if (reducedMotion()) return;
  const px = (x / 100) * window.innerWidth;
  const py = (y / 100) * window.innerHeight;
  const tiles = Array.from(
    document.querySelectorAll<HTMLElement>('[data-jumps]:not([data-jumps="hit"]) .tile'),
    (tile) => {
      const b = tile.getBoundingClientRect();
      return { tile, far: Math.hypot(b.left + b.width / 2 - px, b.top + b.height / 2 - py) };
    },
  );
  // A knock from down by the keys is as clear as one right beside the tiles.
  const nearest = Math.min(...tiles.map((t) => t.far));
  tiles.forEach(({ tile, far }, i) => {
    const away = far - nearest;
    const up = (JOSTLE_PX * strength) / (1 + away / 300);
    const tip = (i % 2 ? 0.45 : -0.45) * up;
    tile.animate(
      [
        { translate: '0 0', rotate: '0deg', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
        {
          translate: `0 ${-up}px`,
          rotate: `${tip}deg`,
          offset: 0.35,
          easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)',
        },
        { translate: '0 0', rotate: `${tip * -0.4}deg`, offset: 0.68, easing: 'ease-out' },
        { translate: `0 ${up * -0.25}px`, rotate: '0deg', offset: 0.84, easing: 'ease-in' },
        { translate: '0 0', rotate: '0deg' },
      ],
      { duration: 340, delay: away * 0.45, composite: 'add' },
    );
  });
}

/**
 * Keys a hint changed wait `ms` to show it. They keep the color they had, where
 * there was one, so they don't give the hint's colors away before it does.
 */
export function holdKeys(ms: number): void {
  for (const key of liveKeys()?.querySelectorAll<HTMLElement>('.key--fresh') ?? []) {
    for (const a of key.getAnimations()) a.effect?.updateTiming({ delay: ms });
    const was = board?.keys.get(key);
    if (was) key.animate([was, was], { duration: ms });
  }
}

/** A move that came while the screen was off or another app was open plays once it's looked at. */
export function waitToBeSeen(): void {
  if (!document.hidden) return;
  const waiting = document.getAnimations().filter((a) => a.playState === 'running');
  for (const a of waiting) a.pause();
  document.addEventListener(
    'visibilitychange',
    () => {
      for (const a of waiting) if (a.playState === 'paused') a.play();
    },
    { once: true },
  );
}

/** Resolves once everything moving on the page has come to rest. With Reduce Motion on, that's now. */
export async function allStill(): Promise<void> {
  if (reducedMotion()) return;
  // Two frames in, what was just drawn has started moving, and so has a change of screen.
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  // What's still loading moves for as long as it takes, so it isn't waited for.
  const ending = document
    .getAnimations()
    .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
  await Promise.allSettled(ending.map((a) => a.finished));
}

let places: Map<string, DOMRect> | null = null;

function handSpots(): HTMLElement[] {
  return Array.from(liveKeys()?.querySelectorAll<HTMLElement>('[data-spot]') ?? []);
}

/** Before a shuffle: where each hand tile (and each gap) sits right now, mid-flight or not. */
export function notePlaces(): void {
  places = null;
  if (reducedMotion()) return;
  endFlights();
  places = new Map(handSpots().map((el) => [el.dataset.spot ?? '', el.getBoundingClientRect()]));
}

/**
 * After a shuffle: each tile is picked up where it was, carried over the
 * others with a little tilt, and set down in its new spot with a small
 * bump, like blocks moved around a rack by hand. Gaps just slide.
 */
export function shuffleIn(): void {
  const from = places;
  places = null;
  if (!from) return;
  handSpots().forEach((el, n) => {
    for (const a of el.getAnimations()) a.cancel();
    const a = from.get(el.dataset.spot ?? '');
    if (!a) return;
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    if (el.classList.contains('key-slot')) {
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: 320,
        easing: EASE,
      });
      return;
    }
    const tilt = n % 2 ? 5 : -5;
    const resting = getComputedStyle(el).boxShadow;
    const lifted = `${resting === 'none' ? '' : `${resting}, `}0 10px 12px rgb(0 0 0 / 20%)`;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)`, boxShadow: resting },
        {
          transform: `translate(${dx * 0.85}px, ${dy * 0.85 - 10}px) scale(1.08) rotate(${tilt / 2}deg)`,
          boxShadow: lifted,
          offset: 0.2,
        },
        {
          transform: `translate(${dx * 0.1}px, ${dy * 0.1 - 8}px) scale(1.08) rotate(${tilt}deg)`,
          boxShadow: lifted,
          offset: 0.7,
        },
        { transform: 'translateY(1px) scale(1.04, 0.93)', boxShadow: resting, offset: 0.86 },
        { transform: 'none', boxShadow: resting },
      ],
      { duration: 460, delay: n * 22, easing: 'ease-in-out', fill: 'backwards' },
    );
  });
}
