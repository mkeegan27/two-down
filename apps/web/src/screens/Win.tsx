import { Tile } from '@two-down/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { burstMs, burstTileSize, layBurst, spotAt } from '../lib/burst';
import { useFocusOnMount } from '../lib/focus';
import { finishWin, names, partner, playMode, view } from '../store';

/** The loose letters are seen for a moment before they go. */
const LOOSE_MS = 420;
/** Then the solved words, and who solved them, before the results come up by themselves. */
const READ_MS = 1300;

/**
 * The win, between the last guess and the results: the letters you've been
 * holding burst into the words you've solved. It plays by itself, and a tap
 * anywhere goes straight to the results.
 */
export function WinScreen() {
  const v = view.value;
  const live = playMode.value === 'live';
  const one = v?.words[1] ?? '';
  const two = v?.words[2] ?? '';
  const seat = live && v ? v.seat : null;
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const tilesRef = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(false);
  const [width] = useState(() => window.innerWidth);
  const words = { 1: one, 2: two };
  const tiles = layBurst(words, seat, width);

  useLayoutEffect(() => {
    const moving = layBurst({ 1: one, 2: two }, seat, width);
    const all = Array.from(tilesRef.current?.children ?? []);
    const began = performance.now();
    let frame = 0;
    const draw = () => {
      const ms = performance.now() - began - LOOSE_MS;
      moving.forEach((tile, n) => {
        const el = all[n];
        if (!(el instanceof HTMLElement)) return;
        const { x, y, angle, lift } = spotAt(tile, ms);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${angle.toFixed(1)}deg) scale(${lift.toFixed(3)})`;
        el.style.zIndex = lift > 1 ? '1' : '0';
      });
      if (ms < burstMs(moving)) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [one, two, seat, width]);

  // Timers rather than frames, so a phone that's put away mid-burst still gets to the results.
  useEffect(() => {
    const down = LOOSE_MS + burstMs(layBurst({ 1: one, 2: two }, seat, width));
    const land = setTimeout(() => {
      setLanded(true);
    }, down);
    const done = setTimeout(finishWin, down + READ_MS);
    return () => {
      clearTimeout(land);
      clearTimeout(done);
    };
  }, [one, two, seat, width]);

  if (!v) return null;
  const n = names.value;
  const who = live ? `You and ${n[partner.value]}` : `${n[1]} and ${n[2]}`;
  return (
    <main class={landed ? 'win win--landed' : 'win'}>
      <div class="win-words">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          You solved it!
        </h1>
        <p class="muted">
          {who}, in {v.turns.length} turns.
        </p>
      </div>
      <div
        class="win-tiles"
        ref={tilesRef}
        style={{ '--tile-size': `${burstTileSize(words, width)}px` }}
        aria-hidden="true"
      >
        {tiles.map(({ letter }, i) => (
          <span key={i} class="win-tile">
            <Tile letter={letter} state="right" delay={`${(i % 7) * 25}ms`} />
          </span>
        ))}
      </div>
      <button type="button" class="win-skip" aria-label="See the results" onClick={finishWin} />
    </main>
  );
}
