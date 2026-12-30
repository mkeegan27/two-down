/**
 * Down to one, the game for one player, and the lab, for experiments that
 * aren't part of the app yet. They're a file of their own, loaded for their
 * addresses (`main.tsx`) or from the start screen (`lib/lab.ts`). Nothing in
 * the app links to /lab.
 */

import type { ComponentType } from 'preact';
import { useFocusOnMount } from '../lib/focus';
import { announcement } from '../store';
import { GAMES } from './games';
import { Party } from './party/Party';
import { path } from './path';
import { SlotPage } from './slot/SlotPage';
import { DownToOne } from './solo/DownToOne';
import { WhatFits } from './solo/WhatFits';

interface Experiment {
  /** Its address: /lab/<slug>, and anything under that. */
  slug: string;
  name: string;
  about: string;
  /** Draws every page under the experiment's address, from `path`. */
  Page: ComponentType;
}

const EXPERIMENTS: readonly Experiment[] = [
  {
    slug: 'what-fits',
    name: 'What fits?',
    about: 'On your own. Get a hint, and find every word it could mean.',
    Page: WhatFits,
  },
  ...GAMES.map((game) => ({
    slug: game.slug,
    name: game.name,
    about: game.about,
    Page: () => <SlotPage key={path.value} game={game} />,
  })),
  {
    slug: 'party',
    name: 'Hint party',
    about: '3 to 8 phones. Everyone hints in secret, and one player guesses.',
    Page: Party,
  },
];

export function Lab() {
  const [, first, slug] = path.value.split('/');
  const Page =
    first === 'lab' ? (EXPERIMENTS.find((e) => e.slug === slug)?.Page ?? List) : DownToOne;
  return (
    <>
      <Page />
      {/* One polite live region, always in the page, as in the app. */}
      <p class="visually-hidden" role="status" aria-live="polite">
        {announcement.value}
      </p>
    </>
  );
}

function List() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen">
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Lab
      </h1>
      <p class="muted">Experiments that aren’t in the game. They may change or disappear.</p>
      <ul class="lab-list">
        {EXPERIMENTS.map(({ slug, name, about }) => (
          <li key={slug}>
            <a class="button lab-link" href={`/lab/${slug}`}>
              {name}
            </a>
            <p class="muted small">{about}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
