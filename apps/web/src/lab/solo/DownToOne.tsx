import { path } from '../path';
import { BadLink } from './BadLink';
import { Countdown } from './Countdown';
import { GuessHints } from './GuessHints';
import { readTarget } from './rules';

/**
 * /lab/down-to-one/3 is two words to give hints for, and /lab/down-to-one/3/hose-nor
 * is those hints, sent to a friend to guess the words from.
 */
export function DownToOne() {
  const asked = readTarget(path.value);
  if (!asked) return <BadLink again="/lab/down-to-one" />;
  const { target, hints } = asked;
  // Keyed by address, so each one starts fresh.
  return hints.length > 0 ? (
    <GuessHints key={path.value} target={target} hints={hints} />
  ) : (
    <Countdown key={path.value} target={target} />
  );
}
