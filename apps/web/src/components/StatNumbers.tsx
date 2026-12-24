import {
  MAX_TURNS,
  type HintTally,
  type PairStats,
  type PlayerStats,
  type Seat,
} from '@two-down/game';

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

/** One player's numbers, about the word they solve. */
export function PlayerNumbers({ player }: { player: PlayerStats }) {
  return (
    <dl class="stat-numbers stat-numbers--small">
      <Stat value={`${player.solved}/${player.played}`} label="Words solved" />
      <Stat value={average(player.averageSolvedOn)} label="Avg. turn solved" />
      <Stat value={player.firstTry} label="First guess" />
    </dl>
  );
}

const HINT_ROWS: readonly { key: keyof HintTally; label: string; swatch?: string }[] = [
  { key: 'best', label: 'Best of the day' },
  { key: 'rightSpot', label: 'Right spot', swatch: 'green' },
  { key: 'inWord', label: 'In the word', swatch: 'yellow' },
  { key: 'allIn', label: 'No grey letters' },
];

/** What each player's hints have shown, side by side, with what's counted between them. */
export function HintNumbers({
  players,
  seats,
  names,
  labelledBy,
}: {
  players: Record<Seat, PlayerStats>;
  /** Whose numbers go on the left, then on the right. */
  seats: readonly [Seat, Seat];
  names: Record<Seat, string>;
  /** The id of the table's heading. */
  labelledBy: string;
}) {
  const [left, right] = seats;
  const name = (seat: Seat) => (
    <th scope="col" class={`hint-numbers-name seat-mark seat-mark--${seat}`}>
      {names[seat]}
    </th>
  );
  return (
    <table class="hint-numbers" aria-labelledby={labelledBy}>
      <thead>
        <tr>
          {name(left)}
          <td />
          {name(right)}
        </tr>
      </thead>
      <tbody>
        {HINT_ROWS.map(({ key, label, swatch }) => (
          <tr key={key}>
            <td class="stat-value">{players[left].hints[key]}</td>
            <th scope="row" class="hint-numbers-label">
              {swatch && <span class={`share-square share-square--${swatch}`} aria-hidden="true" />}
              {label}
            </th>
            <td class="stat-value">{players[right].hints[key]}</td>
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
