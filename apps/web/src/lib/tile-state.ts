import type { TileColor } from '@two-down/game';
import type { TileState } from '@two-down/ui';

/** How each hint color shows on a tile. */
export const STATE_OF: Record<TileColor, TileState> = {
  green: 'right',
  yellow: 'present',
  grey: 'absent',
};
