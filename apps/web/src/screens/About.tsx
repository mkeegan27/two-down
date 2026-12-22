import { wordLengthOn } from '@two-down/game';
import { BackButton } from '../components/BackButton';
import { HowToButton } from '../components/HowToButton';
import { useFocusOnMount } from '../lib/focus';
import { goToStart, today } from '../store';

const CONTACT = '2down@mikekeegan.com';

/** The about page, at /about: why the game was made, and why it takes two. */
export function AboutScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup about">
      <BackButton onClick={goToStart} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        About 2 Down
      </h1>
      <p>
        Hi, I’m Mike. I enjoyed playing the daily games with my wife every morning, so I wanted to
        make one that felt cooperative and satisfying to beat together.
      </p>

      <h2 class="section-title">Why it takes two</h2>
      <p>
        You each have a secret word, and you can’t see yours. Your partner holds its letters, mixed
        with a few decoys, and you hold theirs.
      </p>
      <p>
        You help each other by spelling hints from those letters. Their hints light up your word,
        and yours light up theirs. You solve both or neither.
      </p>

      <h2 class="section-title">Playing together</h2>
      <p>
        There’s a new puzzle every day. Play on two phones and take turns whenever you each have a
        minute, or pass one phone between you.
      </p>
      <p>
        Questions or ideas? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
      <HowToButton length={wordLengthOn(today.value)} />
    </main>
  );
}
