import { wordLengthOn } from '@two-down/game';
import { FootLinks } from '../components/FootLinks';
import { GameMenu } from '../components/GameMenu';
import { HowToButton } from '../components/HowToButton';
import { GoButton } from '../components/GoButton';
import { InAppWarning } from '../components/InAppWarning';
import { Mark } from '../components/Mark';
import { hasSoloWords } from '../components/SoloRow';
import { useFocusOnMount } from '../lib/focus';
import { openLab } from '../lib/lab';
import { inHomeScreenApp } from '../lib/push';
import { notice, play, playTogether, screen, startSolo, today } from '../store';

/**
 * The start screen for someone new, who has usually tapped a shared result
 * and is on their own right now: what the game is, a friend to play it with
 * first, and a short round alone as the backup.
 */
export function FirstVisit() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="home first">
      <div class="home-bar first-bar">
        <GameMenu teamsLink />
      </div>
      <InAppWarning />
      <div class="first-intro">
        <h1 ref={headingRef} tabIndex={-1}>
          <span class="visually-hidden">2 Down</span>
          <Mark />
        </h1>
        <h2 class="screen-title">A daily word puzzle for two</h2>
        <p class="first-lede muted">
          You hold the letters to your friend’s word. They hold the letters to yours.
        </p>
        <HowToButton length={wordLengthOn(today.value)} />
      </div>
      <div class="first-actions">
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <GoButton
          class="button button--primary button--big"
          doing="Dealing your tiles"
          onClick={() => void playTogether()}
        >
          Start a game with a friend
        </GoButton>
        <button type="button" class="button button--quiet" onClick={startSolo}>
          Try it on your own
        </button>
        {inHomeScreenApp() && (
          <button type="button" class="link-button" onClick={openCode}>
            Already playing in your browser?
          </button>
        )}
        {hasSoloWords() && (
          <GoButton class="link-button" onClick={() => void openLab('/down-to-one/words')}>
            Your words in Down to one
          </GoButton>
        )}
        <div class="first-more">
          <button type="button" class="link-button" onClick={play}>
            Same room? One phone
          </button>
          <button type="button" class="link-button" onClick={openCode}>
            Join with a code
          </button>
          <div class="foot-links">
            <FootLinks />
          </div>
        </div>
      </div>
    </main>
  );
}

function openCode() {
  notice.value = null;
  screen.value = 'code';
}
