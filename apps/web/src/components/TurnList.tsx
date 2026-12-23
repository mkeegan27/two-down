import { countsAsTurn, turnsTaken, type Turn } from '@two-down/game';
import { describeTurn, type Names } from '../lib/describe';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

/** Every move so far, numbered by turn. A pass is free, so it has no number. A hint shows as its tiles, and is put into words for screen readers. */
export function TurnList({ turns, names }: { turns: readonly Turn[]; names: Names }) {
  return (
    <ol class="turn-list">
      {turns.map((turn, i) => (
        <li key={i} class={`turn-item turn-item--seat-${turn.seat}`}>
          <span class="turn-item-number" aria-hidden="true">
            {countsAsTurn(turn) && turnsTaken(turns.slice(0, i + 1))}
          </span>
          <div class="turn-item-body">
            {turn.kind === 'hint' && (
              <span class="turn-item-tiles" aria-hidden="true">
                {Array.from(turn.word).map((letter, n) => (
                  <Tile key={n} letter={letter} state={STATE_OF[turn.colors[n] ?? 'grey']} small />
                ))}
              </span>
            )}
            <span class={turn.kind === 'hint' ? 'visually-hidden' : undefined}>
              {describeTurn(turn, names)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
