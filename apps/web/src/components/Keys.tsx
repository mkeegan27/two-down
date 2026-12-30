import type { TileState } from '@two-down/ui';
import { usedSlots } from '../lib/compose';
import { upper } from '../lib/describe';
import {
  addGuessLetter,
  addLetter,
  announce,
  backspace,
  busy,
  clearAll,
  draft,
  shuffleHand,
  tileOrder,
} from '../store';
import { Keyboards, LetterKeys, ShuffleKey, TileKeys, type KeyActions } from './Keyboards';

/** 2 Down's keyboards: your tiles spell a hint, and A to Z types a guess. */
const HINT_KEYS: KeyActions = {
  letter: addLetter,
  back: backspace,
  clear: clearAll,
  resting: busy,
};
const GUESS_KEYS: KeyActions = { ...HINT_KEYS, letter: addGuessLetter };

/** The player's tiles, for a hint. Every turn starts with all of them back. */
function Hand({ hand }: { hand: readonly string[] }) {
  return (
    <TileKeys
      hand={hand}
      used={usedSlots(hand, draft.value)}
      order={tileOrder(hand)}
      keys={HINT_KEYS}
      onUsed={(letter) => {
        announce(`${upper(letter)} is already in your hint.`);
      }}
    />
  );
}

export function ShuffleButton() {
  return <ShuffleKey onShuffle={shuffleHand} resting={busy} />;
}

/** What the hints say about each letter, and which of that is news this turn. */
interface Letters {
  letters: ReadonlyMap<string, TileState>;
  fresh?: ReadonlySet<string> | undefined;
}

/** A to Z for guessing, each key marked with what the hints say about it. */
export function GuessKeys(props: Letters) {
  return <LetterKeys {...props} keys={GUESS_KEYS} />;
}

/** Both, one at a time: the tiles while `hinting`, or else A to Z. */
export function Keyboard({
  hinting,
  hand,
  ...known
}: { hinting: boolean; hand: readonly string[] } & Letters) {
  return (
    <Keyboards
      showing={hinting ? 'tiles' : 'letters'}
      tiles={<Hand hand={hand} />}
      letters={<GuessKeys {...known} />}
    />
  );
}
