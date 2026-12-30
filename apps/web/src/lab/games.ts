/**
 * The games for two being tried out in the lab. To add one: put its rules in
 * `packages/lab`, its screen in a folder here, and an entry in this list.
 */

import { sameLetter } from '@two-down/lab';
import { SameLetter } from './same-letter/SameLetter';
import { labGame, type LabGame } from './slot/game';

export const GAMES: readonly LabGame[] = [
  labGame({
    slug: 'same-letter',
    name: 'Same letter',
    about: 'For two. Pick the same letter as your partner without telling them yours.',
    rules: sameLetter,
    Screen: SameLetter,
  }),
];
