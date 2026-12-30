/**
 * Same letter: the smallest game that uses everything the slot does. There are
 * five letters, and each player picks one in secret. If they're the same the
 * pair has won, and if not they see both and pick again. It's here to try the
 * slot out, and to copy when starting a real one.
 */

import { chance, partnerOf, type PairGame, type Seat } from '@two-down/pair';

type Picks = Partial<Record<Seat, string>>;

interface State {
  letters: string[];
  /** Every round, oldest first. The last is the one being played, until it's a match. */
  rounds: Picks[];
}

export interface SameLetterView {
  letters: string[];
  /** The rounds both have picked in. */
  rounds: { yours: string; theirs: string }[];
  /** This player's pick this round. */
  pick: string | null;
  /** Whether the partner has picked. Never which letter. */
  partnerPicked: boolean;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';
const LETTERS = 5;

const isDone = (round: Picks): round is Record<Seat, string> =>
  round[1] !== undefined && round[2] !== undefined;
const isMatch = (round: Picks) => isDone(round) && round[1] === round[2];

export const sameLetter: PairGame<State, { pick: string }, SameLetterView> = {
  version: 1,

  begin({ seed }) {
    const random = chance(seed);
    const left = Array.from(ALPHABET);
    const letters = Array.from({ length: LETTERS }, () =>
      left.splice(Math.floor(random() * left.length), 1),
    ).flat();
    return { letters: letters.sort(), rounds: [{}] };
  },

  read(raw) {
    const pick = typeof raw === 'object' && raw !== null && 'pick' in raw ? raw.pick : null;
    return typeof pick === 'string' ? { pick } : null;
  },

  play(state, seat, { pick }) {
    if (!state.letters.includes(pick)) return { refused: 'Pick one of the five letters.' };
    const round = { ...state.rounds.at(-1), [seat]: pick };
    const rounds = [...state.rounds.slice(0, -1), round];
    return {
      state: { ...state, rounds: isDone(round) && !isMatch(round) ? [...rounds, {}] : rounds },
    };
  },

  view({ letters, rounds }, seat) {
    const them = partnerOf(seat);
    const last = rounds.at(-1) ?? {};
    return {
      letters,
      rounds: rounds.filter(isDone).map((r) => ({ yours: r[seat], theirs: r[them] })),
      pick: last[seat] ?? null,
      partnerPicked: last[them] !== undefined,
    };
  },

  next({ rounds }) {
    const last = rounds.at(-1) ?? {};
    if (isMatch(last)) return 'over';
    if (last[1] !== undefined) return 2;
    return last[2] !== undefined ? 1 : 'either';
  },
};
