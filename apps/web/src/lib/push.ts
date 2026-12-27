/**
 * "Your turn" notifications in this browser. They're on when the browser
 * holds a push subscription; the server keeps a copy for each team this
 * phone is on.
 *
 * iPhones and iPads only allow this in an app on the Home Screen, so in their
 * browsers all we can do is say how to add it.
 */

import { signal } from '@preact/signals';
import { localToday } from '@two-down/game';
import { fetchPushKey, startPush, stopPush } from './api';
import { loadPushSent, savePushSent } from './storage';

/** Whether this browser gets notifications now. */
export const pushOn = signal(false);

type Support =
  | 'yes'
  /** An iPhone or iPad browser: it works once the game is on the Home Screen. */
  | 'install-first'
  | 'no';

/**
 * Whether this is an iPhone or iPad. An iPad says it's a Mac, but no Mac has
 * a touch screen. Android phones never match.
 */
export function isAppleTouch({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): boolean {
  if (userAgent.includes('Android')) return false;
  return (
    /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  );
}

/** Whether this is an iPhone or iPad's Home Screen app, whose cookies are its own. */
export const inHomeScreenApp = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Whether this is an iPhone or iPad's browser, which a Home Screen app doesn't share teams with. */
export const inAppleBrowser = () => isAppleTouch(navigator) && !inHomeScreenApp();

export function pushSupport(): Support {
  if (inAppleBrowser()) return 'install-first';
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    ? 'yes'
    : 'no';
}

async function subscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'yes' || Notification.permission !== 'granted') return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Turns notifications on. Call it straight from a tap: browsers only ask then. */
export async function turnOnPush(): Promise<'on' | 'blocked' | 'failed'> {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return 'blocked';
    const applicationServerKey = await fetchPushKey();
    await navigator.serviceWorker.register('/sw.js');
    const { pushManager } = await navigator.serviceWorker.ready;
    const made = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    await startPush(made.toJSON());
    forgetPushSent();
    pushOn.value = true;
    return 'on';
  } catch (error) {
    console.error(error);
    return 'failed';
  }
}

export async function turnOffPush(): Promise<void> {
  pushOn.value = false;
  forgetPushSent();
  try {
    const current = await subscription();
    if (!current) return;
    // The browser first: once it's unsubscribed, nothing can arrive, even if we're offline.
    await current.unsubscribe();
    await stopPush(current.endpoint);
  } catch (error) {
    console.error(error);
  }
}

/** Makes the next `syncPush` tell the server, whatever it was told before. */
export function forgetPushSent(): void {
  savePushSent(null);
}

/**
 * On load, and when the phone's teams change: makes sure the server knows about
 * this browser. Telling it counts against the rate limit once for each team, so
 * it's told once a day, or sooner if the teams or the subscription have changed.
 */
export async function syncPush(teamIds: string): Promise<void> {
  try {
    const current = await subscription();
    pushOn.value = current !== null;
    if (!current) return;
    const json = current.toJSON();
    const teams = teamIds.split(' ').sort();
    const sending = JSON.stringify([localToday(), teams, json]);
    if (loadPushSent() === sending) return;
    await startPush(json);
    savePushSent(sending);
  } catch {
    // Offline: it tries again next time.
  }
}

/** Clears notices about the game once it's open. */
export async function closeNotices(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    for (const notice of (await registration?.getNotifications()) ?? []) notice.close();
  } catch {
    // They can be swiped away.
  }
}
