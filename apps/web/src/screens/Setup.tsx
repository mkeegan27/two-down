import { firstSeatOn } from '@two-down/game';
import { useState } from 'preact/hooks';
import { BackButton } from '@two-down/ui';
import { GoButton } from '../components/GoButton';
import { useFocusOnMount } from '../lib/focus';
import { goToStart, localNames, notice, startGame, today } from '../store';

/** Who's playing. Names label the tiles and turns, so each knows whose is whose. */
export function SetupScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [one, setOne] = useState(localNames.value[1]);
  const [two, setTwo] = useState(localNames.value[2]);
  const first = firstSeatOn(today.value);

  return (
    <main class="screen setup">
      <BackButton onClick={goToStart} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Who’s playing?
      </h1>
      <p class="lede">
        You’ll share this phone and pass it between turns. Each of you solves a word that the other
        holds the letters to.
      </p>
      <form
        class="setup-form"
        onSubmit={(event) => {
          event.preventDefault();
          void startGame({ 1: one, 2: two });
        }}
      >
        <div class="field">
          <label for="name-1" class="seat-mark seat-mark--1">
            First player{first === 1 ? ', who goes first today' : ''}
          </label>
          <input
            id="name-1"
            class="text-input"
            type="text"
            value={one}
            maxLength={20}
            autoComplete="off"
            onInput={(e) => {
              setOne(e.currentTarget.value);
            }}
          />
        </div>
        <div class="field">
          <label for="name-2" class="seat-mark seat-mark--2">
            Second player{first === 2 ? ', who goes first today' : ''}
          </label>
          <input
            id="name-2"
            class="text-input"
            type="text"
            value={two}
            maxLength={20}
            autoComplete="off"
            onInput={(e) => {
              setTwo(e.currentTarget.value);
            }}
          />
        </div>
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        <GoButton
          type="submit"
          class="button button--primary button--wide"
          doing="Loading today’s puzzle"
        >
          Start
        </GoButton>
      </form>
    </main>
  );
}
