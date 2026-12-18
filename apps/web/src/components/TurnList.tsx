import type { Turn } from '@two-down/game';
import { describeTurn, type Names } from '../lib/describe';
import { STATE_OF, Tile } from '../Tile';

/** Every turn so far, in words, with the tiles drawn beside each hint. */
export function TurnList({ turns, names }: { turns: readonly Turn[]; names: Names }) {
  return (
    <ol class="turn-list">
      {turns.map((turn, i) => (
        <li key={i} class={`turn-item turn-item--seat-${turn.seat}`}>
          <span class="turn-item-number" aria-hidden="true">
            {i + 1}
          </span>
          <div class="turn-item-body">
            {turn.kind === 'hint' && (
              <span class="turn-item-tiles">
                {turn.tiles.map((t, n) => (
                  <Tile key={n} letter={t.letter} state={STATE_OF[t.color]} small />
                ))}
              </span>
            )}
            <span class="turn-item-text">{describeTurn(turn, names)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
