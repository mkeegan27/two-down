import { Blank, useCover } from '@two-down/ui';
import { useState } from 'preact/hooks';
import { MAX_TURNS, type PairStats, type PlayerStats, type Seat } from '@two-down/game';

/** One decimal place, or a dash before there's anything to average. */
export function average(value: number | null): string {
  return value === null ? '–' : value.toFixed(1).replace(/\.0$/, '');
}

/** The pair's headline numbers: games played, how many solved, and streaks. */
export function PairNumbers({ pair, waiting }: { pair: PairStats; waiting: boolean }) {
  const rate = pair.played === 0 ? 0 : Math.round((pair.won / pair.played) * 100);
  return (
    <dl class="stat-numbers">
      <Stat value={pair.played} label="Played" waiting={waiting} order={0} />
      <Stat value={`${rate}%`} label="Solved" waiting={waiting} order={1} />
      <Stat value={pair.streak} label="Streak" waiting={waiting} order={2} />
      <Stat value={pair.longestStreak} label="Best streak" waiting={waiting} order={3} />
    </dl>
  );
}

const PLAYER_ROWS: readonly { label: string; value: (p: PlayerStats) => number | string }[] = [
  { label: 'Words solved', value: (p) => `${p.solved}/${p.played}` },
  { label: 'Avg. turn solved', value: (p) => average(p.averageSolvedOn) },
  { label: 'First-guess solves', value: (p) => p.firstTry },
  { label: 'One-hint solves', value: (p) => p.oneHintSolves },
  { label: 'Best hint of the day', value: (p) => p.bestHints },
];

/** The chart's place in the line of blocks that lift in turn: after the pair's numbers. */
const CHART = 4;
const AFTER_CHART = CHART + MAX_TURNS + 1;

/** Each player's numbers, side by side, with what's counted between them. */
export function PlayerNumbers({
  players,
  seats,
  names,
  labelledBy,
  waiting,
}: {
  players: Record<Seat, PlayerStats>;
  /** Whose numbers go on the left, then on the right. This phone's player is first. */
  seats: readonly [Seat, Seat];
  names: Record<Seat, string>;
  /** The id of the table's heading. */
  labelledBy: string;
  waiting: boolean;
}) {
  const [me, them] = seats;
  return (
    <table class="player-numbers" aria-labelledby={labelledBy}>
      <thead>
        <tr>
          <th scope="col" class={`section-label seat-mark seat-mark--${me}`}>
            {names[me]}
            <span class="muted"> (you)</span>
          </th>
          <td />
          <th scope="col" class={`section-label seat-mark seat-mark--${them}`}>
            {names[them]}
          </th>
        </tr>
      </thead>
      <tbody>
        {PLAYER_ROWS.map(({ label, value }, i) => (
          <tr key={label}>
            <td class="stat-value">
              <Blank waiting={waiting} order={AFTER_CHART + i * 2}>
                {value(players[me])}
              </Blank>
            </td>
            <th scope="row" class="stat-label">
              {label}
            </th>
            <td class="stat-value">
              <Blank waiting={waiting} order={AFTER_CHART + i * 2 + 1}>
                {value(players[them])}
              </Blank>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stat({
  value,
  label,
  waiting,
  order,
}: {
  value: number | string;
  label: string;
  waiting: boolean;
  order: number;
}) {
  // The label comes second on screen but first to a screen reader, as a dt must.
  return (
    <div class="stat">
      <dt class="stat-label">{label}</dt>
      <dd class="stat-value">
        <Blank waiting={waiting} order={order}>
          {value}
        </Blank>
      </dd>
    </div>
  );
}

/** With more than this many words on one turn, tiles would be slivers, so each row is one block. */
const MOST_TILES = 15;

/**
 * Which turn each player solved their word on, across the table from each
 * other: one tile a word, building out from the turn numbers down the middle.
 * Every row shares one scale, so the graph fits however many games there are.
 * Tapping a row, pointing at it or tabbing to it shows its counts, and a
 * screen reader hears them all.
 */
export function TurnChart({
  players,
  seats,
  names,
  labelledBy,
  waiting,
}: {
  players: Record<Seat, PlayerStats>;
  /** Whose words go on the left, then on the right. This phone's player is first. */
  seats: readonly [Seat, Seat];
  names: Record<Seat, string>;
  /** The id of the chart's heading. */
  labelledBy: string;
  waiting: boolean;
}) {
  const cover = useCover(waiting);
  const [shown, setShown] = useState<number | null>(null);
  const [me, them] = seats;
  const most = Math.max(1, ...players[me].solvedOn, ...players[them].solvedOn);

  return (
    <div
      class={cover ? `turn-chart turn-chart--${cover}` : 'turn-chart'}
      style={{ '--most': most }}
    >
      <div class="turn-chart-names section-label" aria-hidden="true">
        <span class={`seat-mark seat-mark--${me}`}>You</span>
        <span class={`seat-mark seat-mark--${them}`}>{names[them]}</span>
      </div>
      <ol aria-labelledby={labelledBy}>
        {players[me].solvedOn.map((mine, i) => {
          const theirs = players[them].solvedOn[i] ?? 0;
          const turn = i === MAX_TURNS ? `${i + 1}+` : i + 1;
          return (
            <li key={i}>
              <button
                type="button"
                class="turn-chart-row"
                style={{ '--order': CHART + i }}
                aria-pressed={shown === i}
                aria-label={`Turn ${turn}: you ${mine}, ${names[them]} ${theirs}`}
                onClick={() => {
                  setShown(shown === i ? null : i);
                }}
              >
                <Solves seat={me} count={mine} tiles={most <= MOST_TILES} />
                <span class="turn-chart-label">{turn}</span>
                <Solves seat={them} count={theirs} tiles={most <= MOST_TILES} />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** One player's words on one turn, as tiles or a single block, then the count. */
function Solves({ seat, count, tiles }: { seat: Seat; count: number; tiles: boolean }) {
  return (
    <span class={`turn-chart-side turn-chart-side--${seat}`}>
      {count > 0 && (
        <span class="turn-chart-bar" style={{ '--count': count }}>
          {tiles ? (
            Array.from({ length: count }, (_, i) => (
              <span key={i} class="turn-chart-block" style={{ '--tile': i }} />
            ))
          ) : (
            <span class="turn-chart-block turn-chart-block--long" />
          )}
        </span>
      )}
      <span class="turn-chart-count">{count}</span>
    </span>
  );
}
