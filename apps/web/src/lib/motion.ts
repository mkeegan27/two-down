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
  if (!letter || reducedMotion()) return;
  const row = activeRow();
  const tiles = row ? Array.from(row.children) : [];
  const typed = tiles.filter((t) => t.textContent);
  const tile = typed.at(-1);
  if (!(tile instanceof HTMLElement)) return;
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
  // The key reappears on the next render; aim for it then.
  requestAnimationFrame(() => {
    const key = findKey(letter, slot);
    if (!key) {
      ghost.remove();
      return;
    }
    const end = key.getBoundingClientRect();
    key.style.visibility = 'hidden';
    const flight = ghost.animate(
      [
        { transformOrigin: 'top left', transform: `rotate(${tiltOf(tile)})` },
        {
          transformOrigin: 'top left',
          transform: `translate(${end.left - start.left}px, ${end.top - start.top}px) scale(${end.width / start.width}, ${end.height / start.height})`,
        },
      ],
      { duration: 260, easing: EASE },
    );
    const done = () => {
      ghost.remove();
      key.style.visibility = '';
    };
    flight.finished.then(done, done);
  });
}

/**
 * On play: the row's tiles turn straight one by one, left to right. Resolves
 * once the last one is down, so the screen can move on.
 */
export async function straighten(): Promise<void> {
  if (reducedMotion()) return;
  const row = activeRow();
  if (!row) return;
  const tiles = Array.from(row.children).filter(
    (t): t is HTMLElement => t instanceof HTMLElement && !!t.textContent,
  );
  const moves = tiles.map((tile, i) =>
    tile.animate(
      [
        { transform: `rotate(${tiltOf(tile)})` },
        { transform: 'translateY(-3px) rotate(0deg)', offset: 0.5 },
        { transform: 'none' },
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

/**
 * Letters a new hint just pinned: each lifts out of its tile in the hint row,
 * once that row is down, and slides up into its spot in the word.
 */
export function liftUp(panel: HTMLElement, after: number): void {
  if (reducedMotion()) return;
  const risen = panel.querySelectorAll<HTMLElement>('[data-from]');
  risen.forEach((tile, n) => {
    const row = tile.dataset.from;
    const col = Array.prototype.indexOf.call(tile.parentElement?.children ?? [], tile);
    const source = panel.querySelector(`[data-row="${row}"] .word-cells`)?.children[col];
    if (!source) return;
    const a = source.getBoundingClientRect();
    const b = tile.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    const lifted = '0 var(--tile-depth) 0 var(--edge), 0 10px 10px rgb(0 0 0 / 20%)';
    const k = a.width / b.width;
    const o = 'top left';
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
          transform: `translate(${dx}px, ${dy - 10}px) scale(1.05)`,
          boxShadow: lifted,
          offset: 0.3,
        },
        {
          transformOrigin: o,
          transform: 'translateY(-6px) scale(1.05)',
          boxShadow: lifted,
          offset: 0.8,
        },
        { transformOrigin: o, transform: 'none' },
      ],
      { duration: 620, delay: after + n * 120, easing: 'ease-in-out', fill: 'backwards' },
    );
  });
}
