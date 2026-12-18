import { useEffect, useRef, useState } from 'preact/hooks';
import { GiveUp } from './GiveUp';

/**
 * The quiet ⋯ button in the top bar, for the things you rarely need mid-game.
 * For now that's asking to reveal the words, kept out of the way so it isn't
 * the first thing you see when a word is hard. Escape closes it.
 */
export function GameMenu() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    // Capture, so Escape doesn't reach the typing handler first.
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div class="game-menu">
      <button
        ref={buttonRef}
        type="button"
        class="game-menu-button"
        aria-label="Game menu"
        aria-expanded={open}
        aria-controls="game-menu-panel"
        onClick={() => {
          setOpen(!open);
        }}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <div id="game-menu-panel" class="game-menu-panel">
          <GiveUp label="Reveal the words" onDone={close} />
        </div>
      )}
    </div>
  );
}
