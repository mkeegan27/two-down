/**
 * The WebSocket to a game's room, kept open. If it drops (a tunnel, a
 * locked phone, a deploy) it reconnects on its own, backing off up to half a
 * minute, and right away when the page comes back into view or the network
 * returns. Each connect gets a full view from the server, so nothing is
 * replayed and nothing can be missed.
 */

import type { ClientMessage, LookingMessage, ServerMessage } from '@two-down/game';

export type SocketStatus = 'connecting' | 'open' | 'closed';

/** An open line to a room, whichever game is played in it. */
export interface Line<Sent> {
  /** False if it couldn't be sent, because there's no connection. */
  send(message: Sent): boolean;
  /** Drops the connection and connects again, e.g. when the day changes. */
  reconnect(): void;
  close(): void;
}

export interface LineHandlers<Got> {
  onMessage: (message: Got) => void;
  onStatus: (status: SocketStatus) => void;
  /** The server wouldn't connect it, or couldn't be reached. It keeps trying. */
  onTurnedAway: () => void;
}

export type RoomSocket = Line<ClientMessage>;

const MAX_BACKOFF_MS = 30_000;

/** A 2 Down game's room. */
export function openRoom({
  team,
  room,
  ...handlers
}: LineHandlers<ServerMessage> & {
  /** The team whose room it is. */
  team: string;
  /** Which room to ask for on each connect: a day's, an extra game's, or today's if null. */
  room: () => { date: string } | { extra: number } | null;
}): RoomSocket {
  return openLine({
    ...handlers,
    address: () => {
      const query = new URLSearchParams({ team });
      for (const [key, value] of Object.entries(room() ?? {})) query.set(key, String(value));
      return `/api/room?${query}`;
    },
  });
}

/** Opens a room by its address on the server, asked for on each connect, and keeps it open. */
export function openLine<Sent, Got>(
  handlers: LineHandlers<Got> & { address: () => string },
): Line<Sent> {
  let ws: WebSocket | null = null;
  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const site = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

  function connect() {
    clearTimeout(timer);
    if (closed) return;
    handlers.onStatus('connecting');
    const socket = new WebSocket(site + handlers.address());
    ws = socket;
    let opened = false;
    socket.addEventListener('open', () => {
      opened = true;
      retries = 0;
      // The server takes a new connection as someone looking.
      if (document.visibilityState === 'hidden') tellLooking();
      handlers.onStatus('open');
    });
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      try {
        handlers.onMessage(JSON.parse(event.data) as Got);
      } catch {
        // Not a message we know; the next view will set things right.
      }
    });
    socket.addEventListener('close', () => {
      if (ws !== socket) return;
      ws = null;
      handlers.onStatus('closed');
      if (closed) return;
      const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** retries);
      retries += 1;
      timer = setTimeout(connect, delay);
      if (!opened) handlers.onTurnedAway();
    });
  }

  /** Says whether the game is on screen, so the partner's move can notify this phone if not. */
  const tellLooking = () => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    const here = document.visibilityState === 'visible';
    ws.send(JSON.stringify({ type: 'looking', here } satisfies LookingMessage));
  };

  const nudge = () => {
    tellLooking();
    if (!closed && ws === null && document.visibilityState === 'visible') connect();
  };
  document.addEventListener('visibilitychange', nudge);
  window.addEventListener('online', nudge);
  connect();

  return {
    send(message) {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(message));
      return true;
    },
    reconnect() {
      const old = ws;
      ws = null;
      old?.close();
      connect();
    },
    close() {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', nudge);
      window.removeEventListener('online', nudge);
      ws?.close();
      ws = null;
    },
  };
}
