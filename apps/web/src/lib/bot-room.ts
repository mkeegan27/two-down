/**
 * The room a game with the bot is played in. It answers like the server's game
 * room (see `socket.ts`), so the rest of the app can't tell the difference, but
 * it runs on this phone. The bot takes its time and puts its letters down one
 * by one, as a partner on another phone would.
 *
 * The words the bot knows come with this file, so it's only downloaded for a
 * game with the bot.
 */

import {
  applyMove,
  botMove,
  currentSeat,
  gameStatus,
  moveNumber,
  newGame,
  partnerOf,
  secretFor,
  viewFor,
  type IsoDate,
  type KnownWord,
  type Move,
  type Puzzle,
  type ServerMessage,
} from '@two-down/game';
import botData from '../../../../data/bot.json';
import { checkWords } from './api';
import { BOT_NAMES, BOT_PARTNER, type BotGame } from './bot';
import type { RoomSocket, SocketStatus } from './socket';

const data = botData as unknown as {
  games: Puzzle[];
  knows: { zipf: number; words: string }[];
};
const words: KnownWord[] = data.knows.flatMap(({ zipf, words }) =>
  words.split(' ').map((word) => ({ word, zipf })),
);
const lexicon = { isWord: (word: string) => words.some((w) => w.word === word) };

const BOT = partnerOf(BOT_PARTNER);

/** The bot reads the table and thinks, puts down a letter at a time, then looks it over. */
const THINK_MS = [1200, 2600] as const;
const LETTER_MS = [200, 420] as const;
const LOOK_MS = 650;
const KNOCK_BACK_MS = 600;
const between = ([from, to]: readonly [number, number]) => from + Math.random() * (to - from);

/** Game `n` with the bot. It goes first in every other one, starting with the first. */
export function dealBotGame(n: number): BotGame {
  const puzzle = data.games[(n - 1) % data.games.length];
  if (!puzzle) throw new Error('No games to play with the bot');
  const firstSeat = n % 2 === 1 ? BOT : BOT_PARTNER;
  return { n, state: newGame(puzzle, { firstSeat, maxTurns: null }), gaveUp: false };
}

export function openBotRoom(
  start: BotGame,
  handlers: {
    today: IsoDate;
    onMessage: (message: ServerMessage) => void;
    onStatus: (status: SocketStatus) => void;
    /** The game changed, and this is how it stands. */
    onChange: (game: BotGame) => void;
    /** The word list couldn't be reached, so a move wasn't played. */
    onTrouble: () => void;
  },
): RoomSocket {
  let game = start;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Which move is being checked, so an answer that comes too late is dropped. */
  let checking = 0;

  const going = () => !game.gaveUp && gameStatus(game.state) === 'playing';
  const botsTurn = () => going() && currentSeat(game.state) === BOT;
  const nextMove = () => botMove(viewFor(game.state, BOT), words, `game-${game.n}`);

  function change(next: Partial<BotGame>): void {
    game = { ...game, ...next };
    handlers.onChange(game);
  }

  function tell(): void {
    handlers.onMessage({
      type: 'view',
      date: handlers.today,
      extra: game.n,
      view: viewFor(game.state, BOT_PARTNER, game.gaveUp),
      team: { names: BOT_NAMES, online: { 1: true, 2: true } },
      revealAsk: null,
      notified: false,
    });
  }

  /** The bot's turn, if it is: a pause, then its word, letter by letter. */
  function takeTurn(): void {
    clearTimeout(timer);
    if (closed || !botsTurn()) return;
    const move = nextMove();
    const length = move.kind === 'pass' ? 0 : move.word.length;
    let count = 0;
    const step = () => {
      if (move.kind === 'pass' || count === length) {
        const played = applyMove(game.state, BOT, move, lexicon);
        if (!played.ok) throw new Error(`The bot tried a move it can’t make: ${played.error}`);
        change({ state: played.state });
        tell();
        return;
      }
      count += 1;
      handlers.onMessage({
        type: 'spelling',
        turn: moveNumber(game.state),
        kind: move.kind,
        count,
      });
      timer = setTimeout(step, count === length ? LOOK_MS : between(LETTER_MS));
    };
    timer = setTimeout(step, between(THINK_MS));
  }

  async function play(turn: number, move: Move): Promise<void> {
    const check = (checking += 1);
    // An answer never comes before the move has finished being sent, as over a connection.
    await Promise.resolve();
    let known = {
      isWord: (word: string) => word === secretFor(game.state.puzzle, BOT_PARTNER).word,
    };
    try {
      // Asking about the right word would be asking for nothing: it needs no checking.
      if (move.kind !== 'pass' && !known.isWord(move.word)) known = await checkWords([move.word]);
    } catch {
      if (!closed && check === checking) handlers.onTrouble();
      return;
    }
    if (closed || check !== checking) return;
    if (turn !== moveNumber(game.state)) {
      handlers.onMessage({ type: 'refused', reason: 'stale' });
      return;
    }
    const played = applyMove(game.state, BOT_PARTNER, move, known);
    if (!played.ok) {
      const { error: reason, detail } = played;
      handlers.onMessage({ type: 'refused', reason, ...(detail !== undefined && { detail }) });
      return;
    }
    change({ state: played.state });
    tell();
    takeTurn();
  }

  // Once whoever opened it has hold of it.
  queueMicrotask(() => {
    if (closed) return;
    handlers.onStatus('open');
    tell();
    takeTurn();
  });

  return {
    send(message) {
      if (closed) return false;
      if (message.type === 'move') void play(message.turn, message.move);
      else if (message.type === 'reveal' && going()) {
        clearTimeout(timer);
        change({ gaveUp: true });
        tell();
      } else if (message.type === 'knock') {
        // It knocks back.
        const { x, y } = message;
        setTimeout(() => {
          if (!closed) handlers.onMessage({ type: 'knock', x: 100 - x, y });
        }, KNOCK_BACK_MS);
      }
      return true;
    },
    reconnect() {
      checking += 1;
      tell();
    },
    close() {
      closed = true;
      clearTimeout(timer);
      if (!botsTurn()) return;
      // It plays on without being watched, so it's your turn when you come back. Unless that
      // would win the game, which is worth being there for.
      const played = applyMove(game.state, BOT, nextMove(), lexicon);
      if (played.ok && gameStatus(played.state) === 'playing') change({ state: played.state });
    },
  };
}
