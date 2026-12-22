/**
 * The WebSocket to a day's game room, kept open. If it drops (a tunnel, a
 * locked phone, a deploy) it reconnects on its own, backing off up to half a
 * minute, and right away when the page comes back into view or the network
 * returns. Each connect gets a full view from the server, so nothing is
 * replayed and nothing can be missed.
 */

import type { ClientMessage, ServerMessage } from '@two-down/game';

export type SocketStatus = 'connecting' | 'open' | 'closed';

export interface RoomSocket {
  send(message: ClientMessage): boolean;
  /** Drops the connection and connects again, e.g. when the day changes. */
  reconnect(): void;
  close(): void;
}

const MAX_BACKOFF_MS = 30_000;

export function openRoom(handlers: {
  /** The team whose room it is. */
  team: string;
  /** Which room to ask for on each connect: a day's, an extra game's, or today's if null. */
  room: () => { date: string } | { extra: number } | null;
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: SocketStatus) => void;
  /** The server wouldn't connect it, or couldn't be reached. It keeps trying. */
  onTurnedAway: () => void;
}): RoomSocket {
  let ws: WebSocket | null = null;
  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const base = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room`;

  function connect() {
    clearTimeout(timer);
    if (closed) return;
    handlers.onStatus('connecting');
    const query = new URLSearchParams({ team: handlers.team });
    for (const [key, value] of Object.entries(handlers.room() ?? {})) query.set(key, String(value));
    const socket = new WebSocket(`${base}?${query}`);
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
        handlers.onMessage(JSON.parse(event.data) as ServerMessage);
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
    ws.send(JSON.stringify({ type: 'looking', here } satisfies ClientMessage));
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
