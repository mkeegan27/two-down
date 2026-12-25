import type { TeamInfo } from '@two-down/game';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GiveUp } from './GiveUp';
import { HowToPlay } from './HowToPlay';
import { notice, openPractice, practiceVisible, screen, teams } from '../store';
import { NudgePartner } from './NudgePartner';
import { ThemePicker } from './ThemePicker';

/**
 * The quiet ⋯ button in the top bar, for the things you rarely need: light or
 * dark, a link that calls your partner to today's game, and,
 * mid-game, how to play and, on two phones, asking to reveal the words, kept out of the way so it
 * isn't the first thing you see when a word is hard. Escape closes it.
 */
export function GameMenu({
  reveal = false,
  nudge,
  teamsLink = false,
  howTo,
}: {
  reveal?: boolean;
  /** Offer "Your teams" (and practice games, once unlocked), on screens you can leave for them. */
  teamsLink?: boolean;
  /** The team whose partner "Invite … to play" calls. The one being played, by default. */
  nudge?: TeamInfo | null;
  /** Offer "How to play", mid-game: the length of the player's word. */
  howTo?: number;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const howToRef = useRef<HTMLDialogElement>(null);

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
        aria-label="Menu"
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
          <ThemePicker />
          <NudgePartner of={nudge} />
          {teamsLink && (teams.value?.length ?? 0) > 0 && (
            <button
              type="button"
              class="button button--bare menu-item"
              onClick={() => {
                notice.value = null;
                screen.value = 'team-settings';
              }}
            >
              {(teams.value?.length ?? 0) > 1 ? 'Your teams' : 'Your team'}
            </button>
          )}
          {teamsLink && practiceVisible.value && (
            <button type="button" class="button button--bare menu-item" onClick={openPractice}>
              Practice game
            </button>
          )}
          {howTo !== undefined && (
            <button
              type="button"
              class="button button--bare menu-item"
              onClick={() => {
                // Focus is on ⋯ as the sheet opens, so it comes back there.
                close();
                howToRef.current?.showModal();
              }}
            >
              How to play
            </button>
          )}
          {reveal && <GiveUp label="Reveal the words" onDone={close} />}
        </div>
      )}
      {howTo !== undefined && <HowToPlay dialogRef={howToRef} length={howTo} />}
    </div>
  );
}
