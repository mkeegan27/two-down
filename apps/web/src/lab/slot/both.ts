/**
 * Both sides of a game on one page, for trying it without a partner. The page
 * is the room, in place of the server's, and shows two phones in frames, each
 * with only its own seat's view. Frames, so each is a whole page with its own
 * size, keys and tiles, as on a real phone.
 */

import {
  deal,
  readSlotMessage,
  slotView,
  takeMessage,
  type PairGame,
  type Seat,
  type SlotGame,
  type SlotRefusal,
  type SlotView,
  type Words,
} from '@two-down/pair';
import type { Line, LineHandlers } from '../../lib/socket';

export const SIDES = { left: 1, right: 2 } as const satisfies Record<string, Seat>;
export type Side = keyof typeof SIDES;
export const sideOf = (where: string | undefined): Side | null =>
  where === 'left' || where === 'right' ? where : null;

type Reply = SlotView | SlotRefusal;

/** The room: hears from either seat, and answers through `send`. */
export function bothSides({
  name,
  rules,
  seed,
  look,
  send,
}: {
  name: string;
  rules: PairGame;
  seed: string;
  /** Looks words up in the play dictionary. */
  look: (words: string[]) => Promise<Words>;
  send: (seat: Seat, reply: Reply) => void;
}): { arrive: (seat: Seat) => void; hear: (seat: Seat, raw: unknown) => Promise<void> } {
  let game: SlotGame = deal(name, rules, seed, 1);
  const online = { 1: false, 2: false };

  function tell(): void {
    const team = { names: { 1: 'Left', 2: 'Right' }, online: { ...online } };
    for (const seat of [1, 2] as const) {
      if (online[seat]) send(seat, slotView(game, rules, seat, team));
    }
  }

  async function act(seat: Seat, raw: unknown): Promise<void> {
    const message = readSlotMessage(raw);
    if (!message) return;
    const move = message.type === 'move' ? rules.read(message.move) : null;
    const wanted = move === null ? [] : (rules.words?.(move) ?? []);
    let words: Words = { isWord: () => false };
    try {
      if (wanted.length > 0) words = await look(wanted);
    } catch {
      send(seat, {
        type: 'refused',
        reason: 'rules',
        text: 'Couldn’t check that word. Try again.',
      });
      return;
    }
    const next = takeMessage(game, rules, seed, seat, message, words);
    if ('type' in next) {
      send(seat, next);
      return;
    }
    game = next;
    tell();
  }

  // One at a time, in the order they came, as in a room on the server.
  let last = Promise.resolve();
  return {
    arrive(seat) {
      online[seat] = true;
      tell();
    },
    hear(seat, raw) {
      last = last.then(() => act(seat, raw));
      return last;
    },
  };
}

/** What a frame says when it opens, before it has anything to play. */
const HERE = 'here';

/** The line from a phone in a frame to the page around it. */
export function openFrameLine<Sent, Got>(handlers: LineHandlers<Got>): Line<Sent> {
  const post = (message: unknown) => {
    window.parent.postMessage(message, location.origin);
  };
  const hear = (event: MessageEvent) => {
    if (event.source === window.parent && event.origin === location.origin) {
      handlers.onMessage(event.data as Got);
    }
  };
  window.addEventListener('message', hear);
  handlers.onStatus('open');
  post(HERE);
  return {
    send(message) {
      post(message);
      return true;
    },
    reconnect() {
      post(HERE);
    },
    close() {
      window.removeEventListener('message', hear);
    },
  };
}

/** Listens to the two frames, and passes what they say to the room. Returns how to stop. */
export function hearFrames(
  frames: Record<Seat, HTMLIFrameElement>,
  room: ReturnType<typeof bothSides>,
): () => void {
  const hear = (event: MessageEvent) => {
    if (event.origin !== location.origin) return;
    const seat = ([1, 2] as const).find((s) => frames[s].contentWindow === event.source);
    if (!seat) return;
    if (event.data === HERE) room.arrive(seat);
    else void room.hear(seat, event.data);
  };
  window.addEventListener('message', hear);
  return () => {
    window.removeEventListener('message', hear);
  };
}
