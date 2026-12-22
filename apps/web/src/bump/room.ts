/**
 * What the two phones say to each other, and when a fist bump counts.
 *
 * Each player says "in" by pressing the screen, or by a knock, where the phone
 * lets a page feel one. Once both are in at the same moment, the burst starts
 * on both screens at one time by the clock they share.
 */

import { signal } from '@preact/signals';

interface Size {
  width: number;
  height: number;
}

type Message =
  /** I'm in, from `at` until I let go. A knock or a quick tap still counts for a moment after. */
  { t: 'in'; at: number; knock: boolean } | { t: 'out'; at: number } | { t: 'burst'; at: number };

type FromRoom =
  | Message
  | { t: 'room'; seat: 1 | 2; won: boolean; partner: Size | null }
  | { t: 'time'; sent: number; now: number }
  | { t: 'full' };

/** One player's side of the bump. `until` is when it stops counting. */
interface Fist {
  at: number;
  until: number;
}

/** A tap counts for this long after it's let go, so nobody has to count to three. */
const TAP_COUNTS_MS = 1200;
/** Two phones that knocked together felt it at nearly the same time. */
const KNOCK_COUNTS_MS = 450;
/** From the second fist to the burst: long enough for word to reach the other phone. */
const LEAD_MS = 140;

export const seat = signal<1 | 2 | null>(null);
export const won = signal(false);
export const partner = signal<Size | null>(null);
export const full = signal(false);
export const mine = signal<Fist | null>(null);
export const theirs = signal<Fist | null>(null);
/** When the burst starts, by the shared clock. */
export const burstAt = signal<number | null>(null);
/** Whether this phone can feel a knock: it can, it needs asking, or it can't. */
export const knocks = signal<'on' | 'ask' | 'off'>('off');

export const mySize = (): Size => ({ width: window.innerWidth, height: window.innerHeight });

let ws: WebSocket | null = null;
let clockOffset = 0;
let bestTrip = Infinity;

/** The time by the room's clock, which both phones share. */
export const sharedNow = () => performance.timeOrigin + performance.now() + clockOffset;

function phoneId(): string {
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16)).join(
    '',
  );
  try {
    // Per tab, so two tabs on one computer can stand in for two phones.
    const id = sessionStorage.getItem('2down:bump') ?? fresh;
    sessionStorage.setItem('2down:bump', id);
    return id;
  } catch {
    return fresh;
  }
}

const id = phoneId();

export function join(): void {
  connect();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !ws) connect();
  });
  if (typeof DeviceMotionEvent === 'undefined') return;
  // Only iPhones and iPads ask first, and only after a tap.
  if ('requestPermission' in DeviceMotionEvent) knocks.value = 'ask';
  else window.addEventListener('devicemotion', feel);
}

export async function askForKnocks(): Promise<void> {
  const { requestPermission } = DeviceMotionEvent as unknown as {
    requestPermission: () => Promise<'granted' | 'denied'>;
  };
  try {
    if ((await requestPermission()) === 'granted') {
      window.addEventListener('devicemotion', feel);
      return;
    }
  } catch {
    // Turned down, or not asked from a tap.
  }
  knocks.value = 'off';
}

let lastPull: { x: number; y: number; z: number } | null = null;
let lastKnock = 0;

/** A knock is a sudden change in how the phone is moving, not a slow swing. */
function feel(event: DeviceMotionEvent): void {
  const pull = event.accelerationIncludingGravity;
  if (!pull || pull.x === null || pull.y === null || pull.z === null) return;
  knocks.value = 'on';
  const now = { x: pull.x, y: pull.y, z: pull.z };
  const before = lastPull;
  lastPull = now;
  if (!before || !won.value || burstAt.value !== null) return;
  const jolt = Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z);
  if (jolt < 7 || performance.now() - lastKnock < 300) return;
  lastKnock = performance.now();
  fistIn(true);
}

export function connect(): void {
  full.value = false;
  const { width, height } = mySize();
  const query = new URLSearchParams({ id, w: String(width), h: String(height) });
  const socket = new WebSocket(
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/bump?${query}`,
  );
  ws = socket;
  bestTrip = Infinity;
  socket.addEventListener('open', checkClock);
  socket.addEventListener('message', (event) => {
    if (typeof event.data === 'string') hear(JSON.parse(event.data) as FromRoom);
  });
  socket.addEventListener('close', () => {
    if (ws !== socket) return;
    ws = null;
    partner.value = null;
    if (full.value) return;
    setTimeout(() => {
      if (!ws && document.visibilityState === 'visible') connect();
    }, 1000);
  });
}

/** Asks the room the time, a few times over: the quickest answer is the truest. */
function checkClock(): void {
  for (let i = 0; i < 6; i++) {
    setTimeout(() => {
      send({ t: 'time', sent: performance.now() });
    }, i * 150);
  }
}

function send(message: Message | { t: 'time'; sent: number } | { t: 'won' } | { t: 'again' }) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function hear(m: FromRoom): void {
  switch (m.t) {
    case 'full':
      full.value = true;
      return;
    case 'time': {
      const now = performance.now();
      const trip = now - m.sent;
      if (trip >= bestTrip) return;
      bestTrip = trip;
      clockOffset = m.now - (performance.timeOrigin + (m.sent + now) / 2);
      return;
    }
    case 'room':
      seat.value = m.seat;
      partner.value = m.partner;
      if (!m.partner) theirs.value = null;
      if (m.won !== won.value) reset();
      won.value = m.won;
      return;
    case 'in':
      theirs.value = { at: m.at, until: m.knock ? m.at + KNOCK_COUNTS_MS : Infinity };
      meet();
      return;
    case 'out':
      if (theirs.value?.until === Infinity) {
        theirs.value = { ...theirs.value, until: m.at + TAP_COUNTS_MS };
      }
      fade();
      return;
    case 'burst':
      burstAt.value ??= m.at;
      return;
  }
}

/** Starts the burst if both fists were in at the same moment. Either phone may be first to see it. */
function meet(): void {
  const [a, b] = [mine.value, theirs.value];
  if (!a || !b || burstAt.value !== null) return;
  if (Math.max(a.at, b.at) > Math.min(a.until, b.until)) return;
  // Both phones work out the same time; the message covers the one that hears late.
  const at = Math.max(a.at, b.at) + LEAD_MS;
  burstAt.value = at;
  send({ t: 'burst', at });
}

let fading: ReturnType<typeof setTimeout> | undefined;

/** Forgets a fist once it no longer counts, so the screen stops saying it's there. */
function fade(): void {
  clearTimeout(fading);
  fading = setTimeout(() => {
    const now = sharedNow();
    for (const fist of [mine, theirs]) {
      if (fist.value && fist.value.until < now) fist.value = null;
    }
    if (mine.value?.until !== undefined && mine.value.until !== Infinity) fade();
    else if (theirs.value?.until !== undefined && theirs.value.until !== Infinity) fade();
  }, 200);
}

export function fistIn(knock = false): void {
  if (burstAt.value !== null || (mine.value?.until === Infinity && knock)) return;
  const at = sharedNow();
  mine.value = { at, until: knock ? at + KNOCK_COUNTS_MS : Infinity };
  send({ t: 'in', at, knock });
  meet();
  if (knock) fade();
}

export function fistOut(): void {
  if (mine.value?.until !== Infinity) return;
  const at = sharedNow();
  mine.value = { ...mine.value, until: at + TAP_COUNTS_MS };
  send({ t: 'out', at });
  fade();
}

function reset(): void {
  mine.value = null;
  theirs.value = null;
  burstAt.value = null;
}

export function win(): void {
  send({ t: 'won' });
}

export function again(): void {
  send({ t: 'again' });
}
