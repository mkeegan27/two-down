/**
 * The game's sound: notes on struck wood, made here rather than loaded. It's
 * off until someone turns it on in the menu, and the choice stays on this
 * phone only.
 *
 * Browsers keep a page quiet until it's been touched, so with sound on, the
 * first touch or key gets it ready. A tune that starts before that is seen
 * and not heard.
 */

import { signal } from '@preact/signals';
import type { Seat } from '@two-down/game';
import { composeTune, noteOf, type Note } from './tune';

const KEY = '2down:sound';

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

/** Whether sound is on, as picked in the menu. */
export const soundOn = signal(load());

export function setSound(on: boolean): void {
  soundOn.value = on;
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
  if (!on) {
    hush();
    return;
  }
  // What it sounds like, right away.
  play(
    Array.from('down', (letter, i) => ({ midi: noteOf(letter), at: i * 130, strength: 0.3 })),
    true,
  );
}

interface Speaker {
  context: AudioContext;
  /** A small room, and a limit on how loud it gets. */
  room: AudioNode;
  /** What notes are played into. Taking it away stops them all. */
  stage: AudioNode;
}
let speaker: Speaker | null = null;

function getSpeaker(): Speaker | null {
  if (speaker) return speaker;
  if (typeof AudioContext === 'undefined') return null;
  // Plays along with the player's own music instead of stopping it, and keeps to the silent switch.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'ambient';
  const context = new AudioContext();
  const room = buildRoom(context);
  speaker = { context, room, stage: buildStage(context, room) };
  return speaker;
}

function buildStage(context: AudioContext, room: AudioNode): AudioNode {
  const stage = context.createGain();
  stage.connect(room);
  return stage;
}

/** Goes quiet, and forgets any notes still to come, so they don't turn up later. */
function hush(): void {
  if (!speaker) return;
  speaker.stage.disconnect();
  speaker.stage = buildStage(speaker.context, speaker.room);
  void speaker.context.suspend();
}

/** Gets sound ready on a touch, and rests it while nobody's looking. */
export function watchSound(): void {
  const wake = () => {
    if (!soundOn.value) return;
    const context = getSpeaker()?.context;
    if (context && context.state !== 'running') void context.resume().catch(() => undefined);
  };
  for (const event of ['pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(event, wake, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hush();
    else if (speaker) wake();
  });
}

/** How late a note can be and still be worth playing, in ms. */
const LATE_MS = 40;

/**
 * Plays notes from now on, if sound is on. Call what it returns to stop them early.
 * If sound takes a while to wake, notes keep time with the tiles and the late ones
 * are dropped, unless there's nothing on screen to keep time with (`whole`).
 */
function play(notes: readonly Note[], whole = false): () => void {
  const to = soundOn.value && !document.hidden ? getSpeaker() : null;
  if (!to) return () => undefined;
  const { context, stage } = to;
  const began = performance.now();
  let stopped = false;
  let volume: GainNode | null = null;
  const start = () => {
    if (stopped || !soundOn.value) return;
    volume = context.createGain();
    volume.connect(stage);
    const late = whole ? 0 : performance.now() - began;
    for (const { midi, at, strength } of notes) {
      if (at - late < -LATE_MS) continue;
      strike(volume, midi, context.currentTime + Math.max(0, at - late) / 1000 + 0.005, strength);
    }
  };
  if (context.state === 'running') start();
  else context.resume().then(start, () => undefined);
  return () => {
    stopped = true;
    volume?.gain.setTargetAtTime(0, context.currentTime, 0.04);
  };
}

/** Plays the tune the two words make, now, or so that its last chord comes `endAt` ms from now. */
export function playTune(words: Record<Seat, string>, endAt?: number): () => void {
  if (!soundOn.value) return () => undefined;
  const { words: line, bass, chord, end } = composeTune(words);
  const after = endAt === undefined ? 0 : Math.max(0, endAt - end);
  return play([...line[1], ...line[2], ...bass, ...chord].map((n) => ({ ...n, at: n.at + after })));
}

/** Plays letters' notes, each `at` ms from now: ones a hint has just put in their spots. */
export function playLetters(letters: readonly { letter: string; at: number }[]): void {
  if (letters.length === 0) return;
  play(letters.map(({ letter, at }) => ({ midi: noteOf(letter), at, strength: 0.34 })));
}

/** One bar of a marimba: the note, two overtones, and the knock of the mallet. */
function strike(to: AudioNode, midi: number, at: number, strength: number): void {
  const pitch = 440 * 2 ** ((midi - 69) / 12);
  // Low bars ring for longer.
  const ring = Math.min(1.5, 0.95 * (330 / pitch) ** 0.6);
  partial(to, pitch, at, strength, ring);
  partial(to, pitch * 3.95, at, strength * 0.2, ring * 0.3);
  partial(to, pitch * 9.4, at, strength * 0.05, 0.05);
  knock(to, at, strength * 0.5);
}

function partial(to: AudioNode, pitch: number, at: number, strength: number, ring: number): void {
  const { context } = to;
  const tone = context.createOscillator();
  const level = context.createGain();
  tone.frequency.value = pitch;
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(strength, at + 0.002);
  level.gain.exponentialRampToValueAtTime(0.0001, at + ring);
  tone.connect(level).connect(to);
  tone.start(at);
  tone.stop(at + ring + 0.02);
}

const KNOCK_S = 0.018;

function knock(to: AudioNode, at: number, strength: number): void {
  const { context } = to;
  const length = Math.floor(context.sampleRate * KNOCK_S);
  const noise = context.createBuffer(1, length, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const source = context.createBufferSource();
  source.buffer = noise;
  const wood = context.createBiquadFilter();
  wood.type = 'bandpass';
  wood.frequency.value = 1900;
  wood.Q.value = 0.8;
  const level = context.createGain();
  level.gain.value = strength;
  source.connect(wood).connect(level).connect(to);
  source.start(at);
}

/** A small room with soft walls: a short echo, and a limiter so a chord never crackles. */
function buildRoom(context: BaseAudioContext): AudioNode {
  const room = context.createGain();
  const length = Math.floor(context.sampleRate * 1.1);
  const walls = context.createBuffer(2, length, context.sampleRate);
  for (let side = 0; side < 2; side++) {
    const samples = walls.getChannelData(side);
    let soft = 0;
    for (let i = 0; i < length; i++) {
      soft += 0.35 * (Math.random() * 2 - 1 - soft);
      samples[i] = soft * (1 - i / length) ** 3.2;
    }
  }
  const echo = context.createConvolver();
  echo.buffer = walls;
  const echoLevel = context.createGain();
  echoLevel.gain.value = 0.28;
  const limit = context.createDynamicsCompressor();
  limit.threshold.value = -10;
  limit.ratio.value = 5;
  limit.attack.value = 0.002;
  limit.release.value = 0.15;
  room.connect(limit);
  room.connect(echo).connect(echoLevel).connect(limit);
  limit.connect(context.destination);
  return room;
}
