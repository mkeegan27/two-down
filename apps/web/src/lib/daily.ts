/**
 * The daily clock on the phone: how long until the next puzzle, and how to
 * write a puzzle's date.
 */

import type { IsoDate } from '@two-down/game';

/** Milliseconds from `now` to the next local midnight. */
export function msUntilMidnight(now: Date = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime();
}

/** "7h 12m", or "12m" in the last hour, rounded up so it never reads 0m too early. */
export function untilText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** The same, said in full for screen readers: "7 hours 12 minutes". */
export function untilSpoken(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  return h > 0 ? `${part(h, 'hour')} ${part(m, 'minute')}` : part(m, 'minute');
}

/** "Friday, Dec 18", in the phone's own language. */
export function shortDate(date: IsoDate): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(new Date(y, m - 1, d));
}

/** "Fri, Dec 18", in the phone's own language, with the year if it isn't `today`'s. */
export function listDate(date: IsoDate, today: IsoDate): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  }).format(new Date(y, m - 1, d));
}

/** "Friday, December 18, 2026", in the phone's own language. */
export function longDate(date: IsoDate): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
}
