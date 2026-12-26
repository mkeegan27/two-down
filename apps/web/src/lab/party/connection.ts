/**
 * This phone's connection to a hint party. The party lives on the server, and
 * each view it sends replaces the last, so a phone that drops off and comes
 * back is up to date at once.
 */

import { signal } from '@preact/signals';
import type { PartyMessage, PartyReply, PartyView } from '@two-down/game/party';
import { shake } from '../../lib/motion';
import { announce, busy, notice } from '../../store';
import { describeRefusal } from './words';

const ROUTE = '/api/lab/party';
const MAX_BACKOFF_MS = 10_000;

/** The party as this phone may see it, or null until it's connected. */
export const party = signal<PartyView | null>(null);
/** Whether the connection has dropped and is being made again. */
export const dropped = signal(false);

export interface PartyDoor {
  names: string[];
  /** Whether this phone is already in the party. */
  joined: boolean;
}

/** Who's in a party, before joining it. Null if there's no such party. */
export async function lookIn(code: string): Promise<PartyDoor | null> {
  const res = await fetch(`${ROUTE}/${encodeURIComponent(code)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The party answered ${res.status}`);
  return (await res.json()) as PartyDoor;
}

/** Joins a party, or starts one if there's no code. Returns its code, or what to tell the player. */
export async function enter(
  name: string,
  code: string | null,
): Promise<{ code: string } | { problem: string }> {
  try {
    const res = await fetch(code ? `${ROUTE}/${code}` : ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (res.ok) return (await res.json()) as { code: string };
    if (res.status === 409) return { problem: 'This party is full.' };
    if (res.status === 404) return { problem: 'This party is over.' };
    if (res.status === 429) return { problem: 'That was a lot at once. Wait a minute.' };
  } catch {
    // No connection.
  }
  return { problem: 'Couldn’t get in. Check your connection and try again.' };
}

export async function leave(code: string): Promise<void> {
  await fetch(`${ROUTE}/${code}/leave`, { method: 'POST' });
}

let socket: WebSocket | null = null;

/** Connects to a party and stays connected. `onGone` hears that this phone isn't in it any more. */
export function connect(code: string, onGone: () => void): () => void {
  let closed = false;
  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function open() {
    clearTimeout(timer);
    if (closed) return;
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${location.host}${ROUTE}/${code}/room`);
    socket = ws;
    ws.addEventListener('message', (event) => {
      if (socket !== ws) return;
      retries = 0;
      dropped.value = false;
      const reply = JSON.parse(String(event.data)) as PartyReply;
      busy.value = false;
      if (reply.type === 'view') party.value = reply.view;
      else refuse(describeRefusal(reply.reason, reply.detail));
    });
    ws.addEventListener('close', () => {
      if (closed || socket !== ws) return;
      socket = null;
      busy.value = false;
      dropped.value = true;
      timer = setTimeout(open, Math.min(MAX_BACKOFF_MS, 1000 * 2 ** retries++));
      // A browser doesn't say why a socket was turned away, so ask.
      lookIn(code).then(
        (door) => {
          if (!closed && !door?.joined) onGone();
        },
        () => undefined,
      );
    });
  }

  const wake = () => {
    if (socket === null && document.visibilityState === 'visible') open();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  open();
  return () => {
    closed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
    socket?.close();
    socket = null;
    party.value = null;
    dropped.value = false;
    busy.value = false;
  };
}

/** Sends a move. The keys wait for the server's answer. */
export function send(message: PartyMessage): void {
  notice.value = null;
  if (socket?.readyState !== WebSocket.OPEN) {
    refuse('Not connected. Trying again…');
    return;
  }
  busy.value = true;
  socket.send(JSON.stringify(message));
}

/** Says why a move didn't count, and shakes the row it was typed in. */
export function refuse(why: string): void {
  notice.value = why;
  announce(why);
  shake();
}
