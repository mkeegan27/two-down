/**
 * Tells the server the site was opened, once a day, so it can count how many
 * people come, start a game and come back (`visits-live.ts` in apps/server).
 * Only once the page is on screen: programs that load it out of sight, to
 * preview a link or have it ready, aren't people.
 */

import { localToday } from '@two-down/game';
import { isJoinLink } from './api';
import { inHomeScreenApp } from './push';
import { loadPlayed, loadVisited, saveVisited } from './storage';

/** The lab, and links that open practice games, are for whoever is making 2 Down. */
const UNCOUNTED = /^\/(lab|practice)(\/|$)/;

export function watchVisits(): void {
  if (UNCOUNTED.test(location.pathname)) return;
  const invited = isJoinLink();
  let asking = false;
  const count = async () => {
    const today = localToday();
    if (asking || document.visibilityState !== 'visible' || loadVisited() === today) return;
    asking = true;
    try {
      const answer = await fetch('/api/visit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // The Home Screen app starts with nothing saved, but its player came in a browser first.
        body: JSON.stringify({ new: !loadPlayed() && !inHomeScreenApp(), invited }),
      });
      if (answer.ok) saveVisited(today);
    } catch {
      // It tries again the next time the page is opened.
    }
    asking = false;
  };
  void count();
  document.addEventListener('visibilitychange', () => void count());
}
