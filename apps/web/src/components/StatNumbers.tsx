import { MAX_TURNS, type PairStats, type PlayerStats, type Seat } from '@two-down/game';

/** One decimal place, or a dash before there's anything to average. */
export function average(value: number | null): string {
  return value === null ? '–' : value.toFixed(1).replace(/\.0$/, '');
}

/** The pair's headline numbers: games played, how many solved, and streaks. */
export function PairNumbers({ pair }: { pair: PairStats }) {
  const rate = pair.played === 0 ? 0 : Math.round((pair.won / pair.played) * 100);
  return (
    <dl class="stat-numbers">
      <Stat value={pair.played} label="Played" />
      <Stat value={`${rate}%`} label="Solved" />
      <Stat value={pair.streak} label="Streak" />
      <Stat value={pair.longestStreak} label="Best streak" />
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

/** Each player's numbers, side by side, with what's counted between them. */
export function PlayerNumbers({
  players,
  seats,
  names,
  labelledBy,
}: {
  players: Record<Seat, PlayerStats>;
  /** Whose numbers go on the left, then on the right. This phone's player is first. */
  seats: readonly [Seat, Seat];
  names: Record<Seat, string>;
  /** The id of the table's heading. */
  labelledBy: string;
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
        {PLAYER_ROWS.map(({ label, value }) => (
          <tr key={label}>
            <td class="stat-value">{value(players[me])}</td>
            <th scope="row" class="stat-label">
              {label}
            </th>
            <td class="stat-value">{value(players[them])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  // The label comes second on screen but first to a screen reader, as a dt must.
  return (
    <div class="stat">
      <dt class="stat-label">{label}</dt>
      <dd class="stat-value">{value}</dd>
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
}: {
  pair: PairStats;
  /** Turns the latest game took, if it was won. */
  latest: number | null;
  /** The id of the chart's heading. */
  labelledBy: string;
}) {
  const most = Math.max(1, ...pair.distribution);
  const last = pair.distribution.length - 1;
  return (
    <ol class="turn-chart" aria-labelledby={labelledBy}>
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
              <span class="turn-chart-bar" style={{ '--share': count / most }}>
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
