import { useEffect } from 'preact/hooks';
import { WaitingPage } from '../../components/Waiting';
import { path } from '../path';
import { BadLink, Unreachable } from './BadLink';
import { Countdown } from './Countdown';
import { GuessHints } from './GuessHints';
import { Library, readLibrary, WordPage } from './Library';
import { loadPlayed, played, unreachable } from './played';
import { asksForDaily, readTarget } from './rules';
import { scores } from './scores';
import { sync, synced } from './sync';

/**
 * /lab/down-to-one/3 is a word to give hints for, and /lab/down-to-one/3/hose-nor
 * is those hints, sent to a friend to guess the word from. /lab/down-to-one/day3
 * is a word the daily has had. /lab/down-to-one/words lists the ones you've
 * cleared, and /lab/down-to-one/words/3 is one of them.
 */
export function DownToOne() {
  useEffect(() => {
    void loadPlayed();
    void sync();
  }, []);
  if (asksForDaily(path.value) && !played.value) {
    return unreachable.value ? (
      <Unreachable onRetry={() => void loadPlayed()} />
    ) : (
      <WaitingPage>Finding the word…</WaitingPage>
    );
  }
  const page = readLibrary(path.value);
  // Only a phone with no copy of its own has to wait for the server's.
  if (page && !page.word && scores.value.words.length === 0 && !synced.value) {
    return <WaitingPage>Finding your words…</WaitingPage>;
  }
  if (page) return page.word ? <WordPage key={path.value} word={page.word} /> : <Library />;
  const asked = readTarget(path.value, played.value ?? []);
  if (!asked) return <BadLink again="/lab/down-to-one" />;
  const { target, hints } = asked;
  // Keyed by address, so each one starts fresh.
  return hints.length > 0 ? (
    <GuessHints key={path.value} target={target} hints={hints} />
  ) : (
    <Countdown key={path.value} target={target} />
  );
}
