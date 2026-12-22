import { useState } from 'preact/hooks';

/**
 * A name field that starts with the name this phone already knows, even if that
 * arrives after the screen does. Once typed in, it keeps what was typed.
 */
export function useNameField(known: string | null | undefined): [string, (name: string) => void] {
  const [typed, setTyped] = useState<string | null>(null);
  return [typed ?? known ?? '', setTyped];
}
