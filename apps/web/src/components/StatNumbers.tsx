import { Blank, useCover } from '@two-down/ui';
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

/** The chart's place in the line of blocks that lift in turn: after the pair's numbers and average. */
const CHART = 5;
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

/**
 * How many turns each win took, as horizontal bars, like the NYT games. Each
 * bar is labeled with its count, so the chart needs no axis, and a screen
 * reader hears each row as a sentence. The latest game's bar is filled.
 */
export function TurnChart({
  pair,
  latest,
  labelledBy,
  waiting,
}: {
  pair: PairStats;
  /** Turns the latest game took, if it was won. */
  latest: number | null;
  /** The id of the chart's heading. */
  labelledBy: string;
  waiting: boolean;
}) {
  const cover = useCover(waiting);
  const most = Math.max(1, ...pair.distribution);
  const last = pair.distribution.length - 1;
  return (
    <ol
      class={cover ? `turn-chart turn-chart--${cover}` : 'turn-chart'}
      aria-labelledby={labelledBy}
    >
      {pair.distribution.map((count, i) => {
        const turns = i + 1;
        const label = i === last ? `${MAX_TURNS + 1}+` : String(turns);
        const isLatest = latest !== null && Math.min(latest, last + 1) === turns;
        const row = i === last ? `More than ${MAX_TURNS} turns` : plural(turns, 'turn');
        const spoken = `${row}: ${plural(count, 'game')}${isLatest ? ', including your last game' : ''}`;
        return (
          <li
            key={label}
            class={isLatest ? 'turn-chart-row turn-chart-row--latest' : 'turn-chart-row'}
          >
            <span class="visually-hidden">{spoken}</span>
            <span class="turn-chart-label" aria-hidden="true">
              {label}
            </span>
            <span class="turn-chart-track" aria-hidden="true">
              <span
                class="turn-chart-bar"
                style={{ '--share': count / most, '--order': CHART + i }}
              >
                {count}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
