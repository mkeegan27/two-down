/** What the hint party says: refusals, and how each round and game went. */

import { MIN_HINT_LENGTH } from '@two-down/game';
import {
  MIN_PLAYERS,
  type PartyPlayerView,
  type PartyReply,
  type PartyRoundView,
} from '@two-down/game/party';
import { upper } from '../../lib/describe';

type Reason = Extract<PartyReply, { type: 'refused' }>['reason'];

export function describeRefusal(reason: Reason, detail?: string): string {
  const word = detail ? upper(detail) : 'That';
  switch (reason) {
    case 'full':
      return 'The party is full.';
    case 'need-players':
      return `You need ${MIN_PLAYERS} players here to play.`;
    case 'too-short':
      return `A hint needs at least ${MIN_HINT_LENGTH} letters.`;
    case 'not-in-hand':
      return `You don’t have enough ${word}’s.`;
    case 'not-a-word':
      return `${word} isn’t in the word list.`;
    case 'gives-away-secret':
      return `${word} gives the word away. Try another.`;
    case 'wrong-length':
      return 'That isn’t the right length.';
    case 'already-guessed':
      return `You already guessed ${word}.`;
    case 'too-fast':
      return 'That was a lot at once. Wait a minute, then try again.';
    case 'not-now':
      return 'The party has moved on.';
    case 'bad-message':
      return 'Something went wrong. Try again.';
  }
}

/** "Sam", "Sam and Maya", "Sam, Maya and Jo". */
export function list(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

/** Looks names up by player id, for a sentence: the player reading it is "you". */
export const nameIn =
  (players: readonly PartyPlayerView[], you: number) =>
  (id: number): string =>
    id === you ? 'you' : (players.find((p) => p.id === id)?.name ?? 'someone who left');

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How a round went: a heading, and a line on why. */
export function describeEnd(
  round: PartyRoundView,
  name: (id: number) => string,
): { title: string; why: string } {
  const guesser = capital(name(round.guesser));
  switch (round.end) {
    case 'solved': {
      const cracked = round.hints[round.hints.length - round.toCome - 1];
      const by = cracked?.by ?? null;
      const whose = by === null ? '' : name(by) === 'you' ? 'your' : `${name(by)}’s`;
      return {
        title: `${guesser} got it`,
        why:
          cracked && by !== null
            ? `From ${whose} ${upper(cracked.word)}. A point each for ${list([name(round.guesser), name(by)])}.`
            : '',
      };
    }
    case 'clash':
      return {
        title: 'Every hint matched',
        why: `They all cancelled out, so ${name(round.guesser)} had nothing to go on.`,
      };
    case 'skipped':
      return { title: 'Round skipped', why: `${guesser} had to go. No points this time.` };
    default:
      return { title: `${guesser} didn’t get it`, why: 'No points this time.' };
  }
}

/** Who won, by name. Ties share it. */
export function describeWinners(players: readonly PartyPlayerView[], you: number): string {
  const top = Math.max(0, ...players.map((p) => p.score));
  if (top === 0) return 'Nobody scored';
  const winners = players.filter((p) => p.score === top);
  const only = winners[0];
  if (winners.length === 1 && only) return only.id === you ? 'You win' : `${only.name} wins`;
  return `${capital(list(winners.map((p) => nameIn(players, you)(p.id))))} tie`;
}
