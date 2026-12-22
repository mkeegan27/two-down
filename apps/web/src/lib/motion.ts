/**
 * Tile motion on the turn screen: a tile flying from its key into the row,
 * flying back on delete, straightening when played, and a shake when refused.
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

let origin: DOMRect | null = null;

/** Notes where the next placed tile comes from: the key just pressed. */
export function launchFrom(key: Element | null): void {
  origin = key && !reducedMotion() ? key.getBoundingClientRect() : null;
}

function tiltOf(el: Element): string {
  return getComputedStyle(el).getPropertyValue('--tilt').trim() || '-3deg';
}

function fromRect(a: DOMRect, b: DOMRect): string {
  return `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
}

/**
 * Called by the row once a placed tile is in the DOM: it flies in from the
 * key, lands straight, then tips askew like a block set down by hand.
 */
export function land(tile: HTMLElement): void {
  const from = origin;
  origin = null;
  if (!from) return;
  const tilt = tiltOf(tile);
  tile.animate(
    [
      {
        transformOrigin: 'top left',
        transform: `${fromRect(from, tile.getBoundingClientRect())} rotate(0deg)`,
      },
      { transformOrigin: 'top left', transform: 'none', offset: 0.72 },
      { transformOrigin: 'top left', transform: `rotate(${tilt})` },
    ],
    { duration: 340, easing: EASE },
  );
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
 * each home to its own key, the rightmost first.
 */
export function sendAllBack(items: readonly { letter: string; slot?: number | undefined }[]): void {
  if (!items.length || reducedMotion()) return;
  const row = activeRow();
  const typed = row ? Array.from(row.children).filter((t) => t.textContent) : [];
  const tiles = typed.slice(-items.length);
  const ghosts = tiles.map((tile) => {
    if (!(tile instanceof HTMLElement)) return null;
    const start = tile.getBoundingClientRect();
    const ghost = tile.cloneNode(true) as HTMLElement;
    Object.assign(ghost.style, {
      position: 'fixed',
      left: `${start.left}px`,
      top: `${start.top}px`,
      width: `${start.width}px`,
      height: `${start.height}px`,
      margin: '0',
      transform: 'none',
      zIndex: '10',
      pointerEvents: 'none',
    });
    document.body.append(ghost);
    return { ghost, start, tilt: tiltOf(tile) };
  });
  // The keys reappear on the next render; aim for them then.
  requestAnimationFrame(() => {
    ghosts.forEach((g, i) => {
      if (!g) return;
      const item = items[i];
      const key = item ? findKey(item.letter, item.slot) : null;
      if (!key) {
        g.ghost.remove();
        return;
      }
      const end = key.getBoundingClientRect();
      key.style.visibility = 'hidden';
      const flight = g.ghost.animate(
        [
          { transformOrigin: 'top left', transform: `rotate(${g.tilt})` },
          {
            transformOrigin: 'top left',
            transform: `translate(${end.left - g.start.left}px, ${end.top - g.start.top}px) scale(${end.width / g.start.width}, ${end.height / g.start.height})`,
          },
        ],
        { duration: 260, easing: EASE, delay: (ghosts.length - 1 - i) * 35, fill: 'backwards' },
      );
      const done = () => {
        g.ghost.remove();
        key.style.visibility = '';
      };
      flight.finished.then(done, done);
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
  const tiles = Array.from(row.children).filter(
    (t): t is HTMLElement => t instanceof HTMLElement && !!t.textContent,
  );
  // A right guess goes green as each tile settles, and stays green.
  const green = solved ? greenLook() : {};
  const moves = tiles.map((tile, i) =>
    tile.animate(
      [
        { transform: `rotate(${tiltOf(tile)})` },
        { transform: 'translateY(-3px) rotate(0deg)', offset: 0.5 },
        { ...green, transform: 'none' },
      ],
      { duration: 220, delay: i * 70, easing: EASE, fill: 'forwards' },
    ),
  );
  await Promise.allSettled(moves.map((m) => m.finished));
}

/** Puts a straightened row back askew, after the move was refused. */
export function unstraighten(): void {
  const row = activeRow();
  if (!row) return;
  for (const a of row.getAnimations({ subtree: true })) a.cancel();
}

/** A refused move: the row shakes no, and its tiles stay where they were. */
export function shake(): void {
  unstraighten();
  if (reducedMotion()) return;
  activeRow()?.animate(
    [
      { transform: 'none' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(5px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' },
      { transform: 'none' },
    ],
    { duration: 360, easing: 'ease-out' },
  );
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

/** A row arriving while you watch: its tiles drop onto it, left to right. */
export function setDown(row: Element | null): void {
  if (!row || reducedMotion()) return;
  Array.from(row.children).forEach((tile, i) => {
    tile.animate(
      [
        {
          transform: 'translateY(-26px) scale(1.1)',
          visibility: 'hidden',
          easing: 'cubic-bezier(0.55, 0, 1, 0.45)',
        },
        { visibility: 'visible', offset: 0.01 },
        {
          transform: 'translateY(2px) scale(1.06, 0.9)',
          offset: 0.55,
          easing: 'cubic-bezier(0, 0.55, 0.45, 1)',
        },
        { transform: 'translateY(-3px) scale(0.98, 1.03)', offset: 0.78 },
        { transform: 'none' },
      ],
      { duration: 340, delay: i * 60, fill: 'backwards' },
    );
  });
}

/** Game won: every word on screen waves together. */
export async function waveAll(): Promise<void> {
  if (reducedMotion()) return;
  // Your winning guess where you typed it; each other word in its own row.
  const row = activeRow();
  const typed = row?.textContent ? row : null;
  const rows = Array.from(document.querySelectorAll('.word-panel'), (panel) =>
    typed && panel.contains(typed) ? typed : panel.querySelector('div.word-row .word-cells'),
  );
  await Promise.all(rows.map((row) => wave(row)));
}

let places: Map<string, DOMRect> | null = null;

function handSpots(): HTMLElement[] {
  return Array.from(liveKeys()?.querySelectorAll<HTMLElement>('[data-spot]') ?? []);
}

/** Before a shuffle: where each hand tile (and each gap) sits right now, mid-flight or not. */
export function notePlaces(): void {
  places = null;
  if (reducedMotion()) return;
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
