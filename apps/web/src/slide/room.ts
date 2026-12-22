/**
 * What the two phones say to each other, and what each has on screen.
 *
 * The rule that keeps words safe side by side: tiles can't move until both
 * phones have cleared everything else off their screens, and a cleared screen
 * only opens again when the player holding it says they've picked it up.
 */

import { effect, signal } from '@preact/signals';
import { colorWord, type PlayerView, type Turn } from '@two-down/game';
import { reducedMotion } from '../lib/motion';
import { draft, liveView, playMode } from '../store';
import { letGo, type Motion } from './track';

export type Hint = Extract<Turn, { kind: 'hint' }>;

/**
 * - `asking`: my hint is on the table, and I'm waiting for their screen to clear
 * - `ready`: both screens are clear, so I can push it across
 * - `given`: it's on its way, or there
 * - `watching`: my screen is clear, and their hint is coming
 * - `got`: it's here
 * - `changed`: they went back to change it
 */
export type Stage = 'asking' | 'ready' | 'given' | 'watching' | 'got' | 'changed';

type Message =
  | { t: 'table'; hint: Hint; size: Size }
  | { t: 'clear' }
  | { t: 'back' }
  | { t: 'move'; motion: Motion }
  /** Let go for good: the hint is played. `n` is how many came before it. */
  | { t: 'across'; motion: Motion | null; turn: Hint; n: number };

type FromRoom =
  | Message
  | { t: 'room'; seat: 1 | 2; turns: Hint[]; partner: Size | null }
  | { t: 'time'; sent: number; now: number }
  | { t: 'full' };

interface Size {
  width: number;
  height: number;
}

export const seat = signal<1 | 2 | null>(null);
export const turns = signal<Hint[]>([]);
export const partner = signal<Size | null>(null);
export const full = signal(false);
export const online = signal(false);
export const stage = signal<Stage | null>(null);
export const hint = signal<Hint | null>(null);
/** Where the row is, always measured from the middle of the sender's screen. */
export const motion = signal<Motion>({ kind: 'rest', s: 0 });
/** How long a message takes to get from one phone to the other, in ms. */
export const lag = signal<number | null>(null);

export const sending = () =>
  stage.value === 'asking' || stage.value === 'ready' || stage.value === 'given';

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
    const id = sessionStorage.getItem('2down:slide') ?? fresh;
    sessionStorage.setItem('2down:slide', id);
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
  // Both screens have to be clear before a tile can move.
  effect(() => {
    if (stage.value === 'watching')
      whenPainted(() => {
        tell({ t: 'clear' });
      });
  });
}

export function connect(): void {
  full.value = false;
  const { width, height } = mySize();
  const query = new URLSearchParams({ id, w: String(width), h: String(height) });
  const socket = new WebSocket(
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/slide?${query}`,
  );
  ws = socket;
  bestTrip = Infinity;
  socket.addEventListener('open', () => {
    online.value = true;
    checkClock();
  });
  socket.addEventListener('message', (event) => {
    if (typeof event.data === 'string') hear(JSON.parse(event.data) as FromRoom);
  });
  socket.addEventListener('close', () => {
    if (ws !== socket) return;
    ws = null;
    online.value = false;
    partner.value = null;
    if (stage.value === 'ready') stage.value = 'asking';
    if (!full.value) {
      setTimeout(() => {
        if (!ws && document.visibilityState === 'visible') connect();
      }, 1000);
    }
  });
}

/** Asks the room the time, a few times over: the quickest answer is the truest. */
function checkClock(): void {
  for (let i = 0; i < 6; i++) {
    setTimeout(() => {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ t: 'time', sent: performance.now() }));
      }
    }, i * 150);
  }
}

function tell(message: Message): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

/** Runs once the screen as it now stands has really been drawn. */
function whenPainted(act: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(act));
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
    case 'room': {
      const back = !partner.value && m.partner;
      seat.value = m.seat;
      turns.value = m.turns;
      partner.value = m.partner;
      if (!m.partner && stage.value === 'ready') stage.value = 'asking';
      // They dropped off and came back: ask for a clear screen again.
      if (back && stage.value === 'asking') ask();
      return;
    }
    case 'table':
      partner.value = m.size;
      hint.value = m.hint;
      motion.value = { kind: 'rest', s: 0 };
      // Asked twice, it still answers.
      if (stage.value === 'watching') tell({ t: 'clear' });
      stage.value = 'watching';
      return;
    case 'clear':
      if (stage.value === 'asking') {
        checkClock();
        stage.value = 'ready';
      }
      return;
    case 'back':
      if (stage.value === 'watching') stage.value = 'changed';
      return;
    case 'move':
      if (m.motion.kind === 'held') lag.value = Math.max(0, sharedNow() - m.motion.at);
      motion.value = m.motion;
      return;
    case 'across':
      // On the turn screen, it lands there like any other hint.
      if (stage.value !== 'watching') return;
      hint.value = m.turn;
      if (m.motion && !reducedMotion()) motion.value = m.motion;
      else motion.value = { kind: 'rest', s: 0 };
      stage.value = 'got';
      return;
  }
}

function ask(): void {
  if (hint.value) tell({ t: 'table', hint: hint.value, size: mySize() });
}

/** Clears my screen down to this hint, and asks for theirs to clear too. */
export function putOnTable(word: string, theirs: string): void {
  if (!seat.value) return;
  hint.value = { kind: 'hint', seat: seat.value, word, colors: colorWord(word, theirs) };
  motion.value = { kind: 'rest', s: 0 };
  stage.value = 'asking';
  whenPainted(ask);
}

let stopped: ReturnType<typeof setTimeout> | undefined;

/** Under the finger. My tiles sit right at it; the other phone makes up for the time this takes. */
export function hold(s: number, v: number): void {
  clearTimeout(stopped);
  const at = sharedNow();
  motion.value = { kind: 'held', s, v: 0, at };
  tell({ t: 'move', motion: { kind: 'held', s, v, at } });
  // A finger that stops sends nothing more, so say it stopped.
  if (v) {
    stopped = setTimeout(() => {
      hold(s, 0);
    }, 50);
  }
}

export function release(s: number, v: number): void {
  clearTimeout(stopped);
  const screens = { mine: mySize().width, theirs: partner.value?.width ?? mySize().width };
  const glide = letGo(s, v, screens, sharedNow());
  if (reducedMotion()) glide.ms = 1;
  motion.value = glide;
  if (glide.to === 0) tell({ t: 'move', motion: glide });
  else give(glide);
}

/** Plays the hint: across the table, or with no glide, the usual way. */
export function give(glide: Motion | null = null): void {
  if (!hint.value) return;
  stage.value = 'given';
  tell({ t: 'across', motion: glide, turn: hint.value, n: turns.value.length });
}

export function takeBack(): void {
  tell({ t: 'back' });
  stage.value = null;
}

/** Back to my own game, once the phone is in my hands. */
export function pickUp(): void {
  stage.value = null;
}

export function restart(): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'restart' }));
}

/** Points the game's own keys at this hand. */
export function deal(view: PlayerView): void {
  playMode.value = 'live';
  liveView.value = view;
}

export function clearDraft(): void {
  draft.value = [];
}
