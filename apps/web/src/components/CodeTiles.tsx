import { Tile } from '@two-down/ui';
import { useEffect, useState } from 'preact/hooks';
import type { ShortCode } from '../lib/api';

/** `code` while it works, then null, so a dead code is never on screen. */
export function useLiveCode(code: ShortCode | null): ShortCode | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, code.expiresAt - Date.now()) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [code]);
  return code && code.expiresAt > now ? code : null;
}

/** A code to type on another screen, as tiles. */
export function CodeTiles({ code }: { code: string }) {
  return (
    <p class="short-code-tiles">
      <span class="visually-hidden">{Array.from(code).join(' ')}</span>
      {Array.from(code).map((letter, i) => (
        <Tile key={i} letter={letter} variant="plain" />
      ))}
    </p>
  );
}
