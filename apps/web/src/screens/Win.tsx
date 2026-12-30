import { turnsTaken } from '@two-down/game';
import { Tile } from '@two-down/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { burstMs, burstTileSize, layBurst, meetMs, spotAt } from '../lib/burst';
import { useFocusOnMount } from '../lib/focus';
import { openSides } from '../lib/open-sides';
import { playTune } from '../lib/sound';
import { finishWin, names, partner, playMode, view } from '../store';

/** The loose letters are seen for a moment before they go. */
const LOOSE_MS = 320;
/** Then both words, and who solved them, before the results come up by themselves. */
const READ_MS = 1050;

/**
 * The win, between the last guess and the results: the letters you've been
 * holding burst into the words you've solved, and the two words meet with a
 * bump, on the last chord of their tune if sound is on. It plays by itself, and a tap anywhere goes straight to the results.
 */
export function WinScreen() {
  const v = view.value;
  // The solo round is played like two phones, with the partner's part written in advance.
  const live = playMode.value !== 'local';
  const one = v?.words[1] ?? '';
  const two = v?.words[2] ?? '';
  const seat = live && v ? v.seat : null;
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const stopTuneRef = useRef<() => void>(undefined);
  const tilesRef = useRef<HTMLDivElement>(null);
  const [met, setMet] = useState(false);
  const [size] = useState(() => ({ width: openSides().width, height: window.innerHeight }));
  const words = { 1: one, 2: two };
  const tiles = layBurst(words, seat, size);

  useLayoutEffect(() => {
    const moving = layBurst({ 1: one, 2: two }, seat, size);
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
    stopTuneRef.current = playTune({ 1: one, 2: two }, LOOSE_MS + meetMs(moving));
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [one, two, seat, size]);

  // Timers rather than frames, so a phone that's put away mid-burst still gets to the results.
  useEffect(() => {
    const bump = LOOSE_MS + meetMs(layBurst({ 1: one, 2: two }, seat, size));
    const meet = setTimeout(() => {
      setMet(true);
    }, bump);
    const done = setTimeout(finishWin, bump + READ_MS);
    return () => {
      clearTimeout(meet);
      clearTimeout(done);
    };
  }, [one, two, seat, size]);

  if (!v) return null;
  // Left to itself, the last chord rings on over the results.
  const skip = () => {
    stopTuneRef.current?.();
    finishWin();
  };
  const n = names.value;
  const who = live ? `You and ${n[partner.value]}` : `${n[1]} and ${n[2]}`;
  return (
    <main class={met ? 'win win--met' : 'win'}>
      <div class="win-words">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          You solved it!
        </h1>
        <p class="muted">
          {who}, in {turnsTaken(v.turns)} turns.
        </p>
      </div>
      <div
        class="win-tiles"
        ref={tilesRef}
        style={{ '--tile-size': `${burstTileSize(words, size.width)}px` }}
        aria-hidden="true"
      >
        {tiles.map(({ letter }, i) => (
          <span key={i} class="win-tile">
            <Tile
              letter={letter}
              state="right"
              delay={`${(i % 7) * 25}ms`}
              data-leaves={`won-${i}`}
            />
          </span>
        ))}
      </div>
      <button type="button" class="win-skip" aria-label="See the results" onClick={skip} />
    </main>
  );
}
