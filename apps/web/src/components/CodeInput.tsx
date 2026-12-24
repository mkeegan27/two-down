import { useEffect, useState } from 'preact/hooks';
import { Tile } from '@two-down/ui';

const JOIN_LENGTH = 4;
/** A code from the browser, typed in the Home Screen app, is longer. */
const APP_LENGTH = 6;
/** How long the last letter takes to land before the row straightens. */
const LANDING_MS = 360;

/** The caret can't be seen, so it stays where the next letter goes, whatever was tapped. */
function caretToEnd(box: HTMLInputElement): void {
  const end = box.value.length;
  if (box.selectionStart === box.selectionEnd) box.setSelectionRange(end, end);
}

/**
 * The join code, typed into four tile spots. A real text box lies over the
 * tiles, unseen, so typing, pasting and screen readers work as in any other
 * box. Letters land askew, like tiles not played yet, and sit straight once
 * they're all in. With `forApp`, a fifth letter makes room for six.
 */
export function CodeInput({
  id,
  value,
  onChange,
  describedBy,
  forApp = false,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
  describedBy?: string | undefined;
  forApp?: boolean;
}) {
  const length = value.length > JOIN_LENGTH ? APP_LENGTH : JOIN_LENGTH;
  const full = value.length === length;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!full) {
      setSettled(false);
      return;
    }
    const timer = setTimeout(() => {
      setSettled(true);
    }, LANDING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [full]);

  return (
    <div class={`code-input ${length === APP_LENGTH ? 'code-input--long' : ''}`}>
      <input
        id={id}
        type="text"
        value={value}
        required
        minLength={JOIN_LENGTH}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellcheck={false}
        aria-describedby={describedBy}
        onInput={(e) => {
          const box = e.currentTarget;
          // No maxLength: a code pasted with spaces in it should still fit.
          const code = box.value
            .toUpperCase()
            .replace(/[^A-Z]/g, '')
            .slice(0, forApp ? APP_LENGTH : JOIN_LENGTH);
          if (box.value !== code) box.value = code;
          onChange(code);
        }}
        onClick={(e) => {
          caretToEnd(e.currentTarget);
        }}
        onKeyUp={(e) => {
          caretToEnd(e.currentTarget);
        }}
      />
      {Array.from({ length }, (_, i) => {
        const letter = value[i];
        return letter ? (
          <span key={i} class="tile-slot">
            <Tile letter={letter} variant="plain" pending={!(full && settled)} delay="0ms" />
          </span>
        ) : (
          <Tile key={i} letter="" variant="open" />
        );
      })}
    </div>
  );
}
