import type { PartyView } from '@two-down/game/party';
import { busy } from '../../store';
import { send } from './connection';

/** Everyone in the party with their points, or before the first game, just who's here. */
export function Scores({
  view,
  title,
  ranked = false,
}: {
  view: PartyView;
  title: string;
  /** Most points first, rather than in the order they joined. */
  ranked?: boolean;
}) {
  const { players, you, phase } = view;
  const between = phase === 'lobby' || phase === 'over';
  const rows = ranked ? players.toSorted((a, b) => b.score - a.score) : players;
  return (
    <section aria-labelledby="party-scores" class="party-scores">
      <h2 id="party-scores" class="section-label">
        {title}
      </h2>
      <ul class="party-players">
        {rows.map((p) => (
          <li key={p.id} class={p.here ? 'party-player' : 'party-player party-player--away'}>
            <span class="party-player-name">
              {p.name}
              {p.id === you && <span class="muted"> (you)</span>}
              {p.robot && <span class="muted"> (robot)</span>}
              {!p.here && <span> (away)</span>}
            </span>
            {between && p.robot && (
              <button
                type="button"
                class="button button--text party-remove"
                aria-label={`Remove ${p.name}`}
                disabled={busy.value}
                onClick={() => {
                  send({ type: 'remove-robot', id: p.id });
                }}
              >
                Remove
              </button>
            )}
            {phase !== 'lobby' && (
              <span class="party-score">
                {p.score}
                <span class="visually-hidden"> {p.score === 1 ? 'point' : 'points'}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
