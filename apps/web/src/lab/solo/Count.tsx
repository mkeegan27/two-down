import { useEffect, useRef, useState } from 'preact/hooks';
import { reducedMotion } from '../../lib/motion';

const FALL_MS = 700;

export const number = (n: number) => n.toLocaleString('en-US');

export const possible = (n: number) => `${number(n)} ${n === 1 ? 'word is' : 'words are'} possible`;

/** "3 words are possible", with the number falling to its new value whenever it changes. */
export function Count({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);
  useEffect(() => {
    const from = fromRef.current;
    fromRef.current = value;
    if (from === value) return;
    if (reducedMotion()) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function fall(now) {
      const t = Math.min(1, Math.max(0, now - start) / FALL_MS);
      // Fast, then settling. By ratio, since 40 to 4 should feel as big as 3,000 to 300.
      setShown(Math.round(from * (value / from) ** (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(fall);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [value]);
  return (
    <>
      <span aria-hidden="true">
        <span class="count">{number(shown)}</span> {shown === 1 ? 'word is' : 'words are'} possible
      </span>
      <span class="visually-hidden">{possible(value)}</span>
    </>
  );
}
