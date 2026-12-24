/**
 * Tile motion on the turn screen: a key flying into the row as a tile,
 * flying back as a key on delete, straightening when played, and a shake when refused.
 *
 * These work on the DOM directly, with the browser's own animations, so the
 * game state never waits on them except where a move would otherwise leave
 * the screen mid-motion. With Reduce Motion on, every one is a no-op.
 */

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export function reducedMotion(): boolean {
  if (typeof matchMedia === 'undefined') return true;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function liveKeys(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.keyboard-layer:not(.keyboard-layer--idle)');
}

/** The row of slots the keys are typing into. */
function activeRow(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.word-input[aria-pressed="true"] .word-cells');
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
  if (!items.length || reducedMotion()) return;
  const row = activeRow();
  const typed = row ? Array.from(row.children).filter((t) => t.textContent) : [];
  const starts = typed.slice(-items.length).map((tile) => {
    if (!(tile instanceof HTMLElement)) return null;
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
      const key = item && from ? findKey(item.letter, item.slot) : null;
      if (!item || !from || !key) return;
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
          boxShadow: 'none',
          color: 'transparent',
          outline: '1px dashed var(--tile-empty)',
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
  const row = activeRow();
  if (!row) return;
  // Played as the last letter was still on its way: let it land first.
  await Promise.all(Array.from(landing.values(), (f) => f.done));
  const tiles = Array.from(row.children).filter(
    (t): t is HTMLElement => t instanceof HTMLElement && !!t.textContent,
  );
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
  const row = activeRow();
  if (!row || reducedMotion()) return undefined;
  const tiles = Array.from(row.children).filter((t) => !!t.textContent);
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
function unstraighten(row: HTMLElement): void {
  for (const tile of row.children) {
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
  const row = activeRow();
  if (!row) return;
  // A letter still on its way would miss a row that's moving.
  endFlights();
  unstraighten(row);
  if (reducedMotion()) return;
  shakeNo(row);
}

function shakeNo(row: Element, delay = 0): Animation {
  return row.animate(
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
  const row = mine ? activeRow() : null;
  const parts = document.querySelectorAll<HTMLElement>('.word-panel, .word-panel .word-input');
  board = {
    tops: new Map(Array.from(parts, (el) => [el, el.getBoundingClientRect().top])),
    played: Array.from(row?.children ?? [])
      .filter((t): t is HTMLElement => t instanceof HTMLElement && !!t.textContent)
      .map(poseOf),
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
}

/** Whether the move being shown is this player's own, so its tiles come from the row they were in. */
export function playedHere(): boolean {
  return !!board?.played.length;
}

const GLIDE = { duration: 320, easing: EASE };

/**
 * After a move shows: the words glide to where it leaves them, and the tiles
 * this player just played go from the row they were typed in to `landed`,
 * the row they are now. With `hop`, they do a little wave once they're there.
 */
export function settleBoard(landed: HTMLElement | null, hop = false): void {
  const from = board;
  board = null;
  if (!from) return;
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
  const trips = Array.from(landed.children).flatMap((tile, i) => {
    const start = from.played[i];
    if (!start || !(tile instanceof HTMLElement)) return [];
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
export async function wave(row: Element | null = activeRow()): Promise<void> {
  if (!row || reducedMotion()) return;
  const hops = Array.from(row.children, (tile, i) =>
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
    boxShadow: `0 ${v('--tile-depth')} 0 ${v('--tile-right-edge')}`,
    borderColor: 'transparent',
  };
}

/**
 * Letters a new hint just placed: once its row is down, each lifts out of its
 * hint tile, which dips as it lets go, and slides up into its spot in the
 * word, or into the chips if its spot isn't known yet.
 */
export function liftUp(panel: HTMLElement, after: number): void {
  if (reducedMotion()) return;
  // In the order the hint spells them, left to right.
  const risen = Array.from(panel.querySelectorAll<HTMLElement>('[data-from]'), (tile) => ({
    tile,
    row: Number(tile.dataset.from),
    col:
      tile.dataset.col !== undefined
        ? Number(tile.dataset.col)
        : Array.prototype.indexOf.call(tile.parentElement?.children ?? [], tile),
  })).sort((x, y) => x.row - y.row || x.col - y.col);
  risen.forEach(({ tile, row, col }, n) => {
    const source = panel.querySelector(`[data-row="${row}"] .word-cells`)?.children[col];
    if (!(source instanceof HTMLElement)) return;
    const a = source.getBoundingClientRect();
    const b = tile.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    const lifted = '0 var(--tile-depth) 0 var(--edge), 0 10px 10px rgb(0 0 0 / 20%)';
    const k = a.width / b.width;
    const o = 'top left';
    const delay = after + n * 80;
    tile.animate(
      [
        {
          transformOrigin: o,
          transform: `translate(${dx}px, ${dy}px) scale(${k})`,
          visibility: 'hidden',
        },
        {
          transformOrigin: o,
          transform: `translate(${dx}px, ${dy}px) scale(${k})`,
          visibility: 'visible',
          offset: 0.01,
        },
        {
          transformOrigin: o,
          transform: `translate(${dx}px, ${dy - 8}px) scale(${Math.max(k, 1) * 1.05})`,
          boxShadow: lifted,
          offset: 0.25,
        },
        {
          transformOrigin: o,
          transform: 'translateY(-5px) scale(1.05)',
          boxShadow: lifted,
          offset: 0.8,
        },
        { transformOrigin: o, transform: 'none' },
      ],
      { duration: 480, delay, easing: 'ease-in-out', fill: 'backwards' },
    );
    // Its spot in the word stays marked until it gets there. Chips have none.
    if (tile.dataset.col === undefined) {
      const slot = { ...NO_TILE, color: 'transparent', transform: 'none', visibility: 'visible' };
      tile.animate([slot, slot], { duration: delay });
    }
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

/** What shows in a tile's place until your partner's block lands there. */
export type Spot = 'nothing' | 'slot' | 'pinned';

/** A plain block, as every tile is until it's played. */
const PLAIN = {
  backgroundColor: 'var(--color-surface)',
  color: 'var(--color-ink)',
  boxShadow: '0 var(--tile-depth) 0 var(--tile-edge)',
  borderColor: 'transparent',
  // A wrong guess is struck through once it's been shaken.
  textDecorationColor: 'transparent',
};

const NO_TILE = {
  backgroundColor: 'transparent',
  boxShadow: 'none',
  outline: 'var(--tile-border) dashed var(--tile-empty)',
  outlineOffset: 'calc(-1 * var(--tile-border))',
};

function spotLook(spot: Spot): Keyframe {
  if (spot === 'nothing') return { opacity: 0 };
  if (spot === 'pinned') return { ...greenLook(), transform: 'none' };
  return { ...NO_TILE, color: 'var(--tile-ghost-ink)', transform: 'none' };
}

/** Your partner's blocks on their way across, and what each does once it's down. */
let arriving: { flights: Flight[]; settling: Animation[] } | null = null;

function endArrival(): void {
  const now = arriving;
  arriving = null;
  for (const f of now?.flights ?? []) f.end();
  for (const a of now?.settling ?? []) a.cancel();
}

/**
 * Your partner's move, landing while you watch. Their blocks come over the top
 * of the screen, as if from across the table, and are set down one at a time,
 * plain and askew. Then they turn straight, left to right, and take on their
 * colors, as they did on your partner's phone. A guess that's `wrong` is
 * shaken first. Returns how long until the last one is straight, in ms.
 *
 * It's only for show: the move is already played, and nothing waits for this.
 */
export function comeAcross(
  row: Element | null | undefined,
  { spots = () => 'nothing', wrong = false }: { spots?: (i: number) => Spot; wrong?: boolean } = {},
): number {
  if (!row || reducedMotion()) return 0;
  endArrival();
  const tiles = Array.from(row.children).filter((t): t is HTMLElement => t instanceof HTMLElement);
  // A long word takes no longer to set down than a six-letter one.
  const gap = Math.min(110, 550 / Math.max(1, tiles.length - 1));
  const flight = 440;
  const down = (tiles.length - 1) * gap + flight;
  const turn = down + (wrong ? 380 : 120);
  const flights: Flight[] = [];
  const settling: Animation[] = [];
  tiles.forEach((tile, i) => {
    // Where it rests, not where another entrance has it.
    for (const a of tile.getAnimations()) a.cancel();
    const pose = poseOf(tile);
    // From the page's corner rather than the screen's, so scrolling carries it along.
    const x = pose.x + window.scrollX;
    const y = pose.y + window.scrollY;
    const top = window.scrollY - parseFloat(pose.look.height);
    const from = x + (window.scrollX + window.innerWidth / 2 - x) * 0.35;
    const angle = i % 2 ? 2.5 : -3;
    const at = (x: number, y: number, rest: string) =>
      `translate(${x}px, ${y}px) translate(-50%, -50%) ${rest}`;
    const look = { ...pose.look, ...PLAIN };
    const lifted = { ...look, boxShadow: `${PLAIN.boxShadow}, 0 14px 12px rgb(0 0 0 / 18%)` };
    const resting = { ...look, boxShadow: `${PLAIN.boxShadow}, 0 0 0 transparent` };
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
    const across = fly(
      tile.textContent,
      [
        {
          ...lifted,
          transform: at(from, top, `scale(1.2) rotate(${angle * 3}deg)`),
          easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)',
        },
        {
          ...lifted,
          transform: at(x, y - 12, `scale(1.12) rotate(${angle}deg)`),
          offset: 0.68,
          easing: 'ease-in',
        },
        {
          ...resting,
          transform: at(x, y + 2, `scale(1.05, 0.92) rotate(${angle}deg)`),
          offset: 0.84,
          easing: 'ease-out',
        },
        { ...resting, transform: at(x, y, `rotate(${angle}deg)`) },
      ],
      { duration: flight, delay: i * gap },
      tile,
      spotLook(spots(i)),
    );
    across.ghost.classList.add('tile-flying--page');
    flights.push(across);
  });
  if (wrong) settling.push(shakeNo(row, down + 60));
  arriving = { flights, settling };
  return turn + (tiles.length - 1) * 70 + 240;
}

/** Your partner solved their word while you watch: it lands, then does a little wave. */
export function solveAcross(row: Element | null, spots: (i: number) => Spot): void {
  if (reducedMotion()) return;
  comeAcross(row, { spots });
  const now = arriving;
  void Promise.all(now?.settling.map((a) => a.finished) ?? []).then(
    () => wave(row),
    () => undefined,
  );
}

/** Keys keep the color they had for `ms`, so they don't give a hint's colors away before it does. */
export function holdKeys(ms: number): void {
  for (const [key, was] of board?.keys ?? []) {
    if (!key.isConnected || !key.classList.contains('key--fresh')) continue;
    for (const a of key.getAnimations()) a.effect?.updateTiming({ delay: ms });
    key.animate([was, was], { duration: ms });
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
