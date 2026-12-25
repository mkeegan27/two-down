/** The private metrics page's HTML, apart from its routes so it's tested without a runtime. */

import type { MetricsReport, Share } from './metrics.ts';

const percent = ({ count, of }: Share) => (of === 0 ? '–' : `${Math.round((100 * count) / of)}%`);
const outOf = ({ count, of }: Share, things: string) =>
  of === 0 ? 'Not enough days yet' : `${count} of ${of} ${things}`;

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

const stat = (label: string, value: string | number, note: string) =>
  `<div><dt>${label}</dt><dd class="value">${value}</dd><dd class="note">${note}</dd></div>`;

/** The page. Plain HTML with no script. Everything in it is a number or a date, so nothing needs escaping. */
export function metricsPage(r: MetricsReport): string {
  const rows = r.days
    .map(
      (d) =>
        `<tr><th scope="row">${dayLabel(d.date)}</th><td>${d.newPairs}</td><td>${d.played}</td><td>${d.solved}</td></tr>`,
    )
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>2 Down metrics</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>2 Down metrics</h1>
<h2>Pairs</h2>
<dl>
${stat('Playing today', r.playedToday, 'pairs')}
${stat('Playing this week', r.playedThisWeek, 'pairs, last 7 days')}
${stat('All pairs', r.pairs, `${r.newThisWeek} new in the last 7 days`)}
</dl>
<h2>Coming back</h2>
<dl>
${stat('The next day', percent(r.nextDay), outOf(r.nextDay, 'pairs'))}
${stat('A week later', percent(r.weekLater), outOf(r.weekLater, 'pairs'))}
</dl>
<h2>Games</h2>
<dl>
${stat('Finished', percent(r.finished), outOf(r.finished, 'games'))}
${stat('Solved', percent(r.solved), outOf(r.solved, 'finished games'))}
${stat('Average turns', r.averageTurns === null ? '–' : r.averageTurns.toFixed(1), 'in solved games')}
</dl>
<h2>Extra games</h2>
<dl>
${stat('Tried one', r.extras.people, 'people')}
${stat('Pairs', r.extras.pairs, `of ${r.pairs} have tried one`)}
${stat('Games', r.extras.games, `${r.extras.finished} finished`)}
</dl>
<h2>Down to one</h2>
<dl>
${stat('Playing today', r.solo.playedToday, 'people')}
${stat('Playing this week', r.solo.playedThisWeek, 'people, last 7 days')}
${stat('All players', r.solo.people, 'people')}
${stat('The next day', percent(r.solo.nextDay), outOf(r.solo.nextDay, 'came back'))}
${stat('A week later', percent(r.solo.weekLater), outOf(r.solo.weekLater, 'came back'))}
${stat('Words cleared', r.solo.inOne.of, `${r.solo.inOne.count} in one hint`)}
${stat('Friends who guessed', r.solo.joined.of, `new to it, ${r.solo.joined.count} went on to play`)}
</dl>
<h2 id="days">Last two weeks</h2>
<table aria-labelledby="days">
<thead><tr><th scope="col">Day</th><th scope="col">New pairs</th><th scope="col">Played</th><th scope="col">Solved</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<p>Counts two-phone daily games. Coming back is measured from a pair’s first game, on exactly the next day and exactly seven days later. One-phone and practice games aren’t counted. Extra games appear only under their own heading: someone has tried one once they’ve taken a turn in it, and a person playing with two partners counts once for each. Someone plays Down to one when they give a hint, and a word counts the first time they clear it.</p>
</main>
</body>
</html>`;
}

// The app's own colors (packages/ui/src/tokens.css), light and dark by the phone's setting.
const STYLE = `
:root { color-scheme: light dark; --bg: #f7f3ea; --ink: #22201c; --muted: #5f594e; --rule: #ddd5c6; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #1a1917; --ink: #f2efe8; --muted: #b0a898; --rule: #3d3a34; }
}
* { box-sizing: border-box; margin: 0; }
body { background: var(--bg); color: var(--ink); font: 1rem/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
main { max-width: 34rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1, h2 { font-family: Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif; line-height: 1.15; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.125rem; margin-top: 2rem; padding-bottom: 0.5rem; border-bottom: 1px solid var(--rule); }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: 1rem; padding-top: 1rem; }
dt { font-size: 0.875rem; }
.value { font-size: 2.25rem; font-weight: 600; line-height: 1.15; }
.note, p { font-size: 0.875rem; color: var(--muted); }
p { margin-top: 1.5rem; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 0.5rem 0; text-align: right; font-weight: 400; border-bottom: 1px solid var(--rule); }
th:first-child { text-align: left; }
thead th { font-size: 0.875rem; color: var(--muted); }
`;
