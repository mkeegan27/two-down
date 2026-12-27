import {
  addDays,
  firstSeatOn,
  puzzleLabel,
  wordLengthOn,
  type IsoDate,
  type Seat,
} from '@two-down/game';
import { useEffect, useState } from 'preact/hooks';
import { msUntilMidnight, untilSpoken, untilText } from '../lib/daily';
import type { Names } from '../lib/describe';
import { NotifyButton } from './Notify';

/**
 * The end of the results: who goes first tomorrow, and when the puzzle opens.
 * If your partner does, a button tells you when they've played. If today's
 * puzzle is still to play, it points to that instead.
 */
export function NextPuzzle({
  today,
  open,
  daily,
  names,
  me,
  onPlay,
}: {
  /** The day it is now, where the game's played. */
  today: IsoDate;
  /** Whether today's puzzle is there to play: this was yesterday's, or the game an invite opened with. */
  open: boolean;
  /** Whether that's the daily, or an extra game because one of you has had the daily. */
  daily: boolean;
  names: Names;
  /** Your seat, or null on one phone, where nobody is "you". */
  me: Seat | null;
  /** Opens today's game, for when it's already out. */
  onPlay: () => void;
}) {
  if (open) {
    return (
      <section class="next-puzzle" aria-labelledby="next-title">
        <h2 id="next-title" class="next-puzzle-title">
          {daily ? 'The daily is open' : 'Your extra game is open'}
        </h2>
        <button type="button" class="button button--wide" onClick={onPlay}>
          {daily ? 'Play the daily' : 'Play the extra game'}
        </button>
      </section>
    );
  }

  const next = addDays(today, 1);
  const label = puzzleLabel(next);
  if (!label) return null;
  const first = firstSeatOn(next);
  const long = wordLengthOn(next) > wordLengthOn(today);
  return (
    <section class="next-puzzle" aria-labelledby="next-title">
      <div>
        <h2 id="next-title" class="next-puzzle-title">
          {first === me ? 'You go' : `${names[first]} goes`} first tomorrow
        </h2>
        <p class="muted small">
          {label} opens in <Countdown />.{long && ` ${wordLengthOn(next)} letters.`}
        </p>
      </div>
      {me !== null && first !== me && <NotifyButton partner={names[first]} />}
    </section>
  );
}

/** "7h 12m", kept up to date while the screen is open. */
function Countdown() {
  const [ms, setMs] = useState(() => msUntilMidnight());
  useEffect(() => {
    const id = setInterval(() => {
      setMs(msUntilMidnight());
    }, 30_000);
    return () => {
      clearInterval(id);
    };
  }, []);
  return (
    <>
      <span aria-hidden="true">{untilText(ms)}</span>
      <span class="visually-hidden">{untilSpoken(ms)}</span>
    </>
  );
}
