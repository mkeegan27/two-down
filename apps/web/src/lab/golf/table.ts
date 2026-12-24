import { newGame } from '@two-down/game';
import { useLayoutEffect } from 'preact/hooks';
import { YOU } from '../../lib/solo';
import { busy, draft, guessDraft, mode, notice, playMode, soloGame } from '../../store';
import type { Hole } from './rules';

/**
 * Lays a hole's tiles out for the game's own keys. They type into the store's
 * solo game, so the hole's word sits on both sides of it: the one you hint at,
 * and, for a friend, the one you guess. It stays in memory and is never saved.
 */
export function useTable(
  { word, decoys }: Pick<Hole, 'word' | 'decoys'>,
  typing: 'hint' | 'guess',
): void {
  useLayoutEffect(() => {
    const side = { word, decoys };
    playMode.value = 'solo';
    soloGame.value = newGame({ words: [side, side] }, { firstSeat: YOU, maxTurns: null });
    mode.value = typing;
    clearTyping();
    busy.value = false;
  }, [word, decoys, typing]);
}

export function clearTyping(): void {
  draft.value = [];
  guessDraft.value = '';
  notice.value = null;
}
