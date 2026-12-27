/** The private metrics page's HTML, apart from its routes so it's tested without a runtime. */

import type { Funnel } from './funnel.ts';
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

type Day = readonly [date: string, ...counts: number[]];

const table = (id: string, title: string, columns: readonly string[], days: readonly Day[]) =>
  `<h2 id="${id}">${title}</h2>
<table aria-labelledby="${id}">
<thead><tr><th scope="col">Day</th>${columns.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>
<tbody>${days
    .map(
      ([date, ...counts]) =>
        `<tr><th scope="row">${dayLabel(date)}</th>${counts.map((n) => `<td>${n}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody>
</table>`;

/** A way in, as a table: each step, how many reached it, and out of how many. */
const funnel = (id: string, title: string, first: string, f: Funnel) => {
  const step = (label: string, count: number, share: string) => {
    const width = f.landed === 0 ? 0 : Math.min(100, (100 * count) / f.landed);
    return `<tr><th scope="row">${label}<span class="bar" style="width:${width.toFixed(1)}%"></span></th><td>${count}</td><td>${share}</td></tr>`;
  };
  const from = (label: string, share: Share) =>
    step(
      label,
      share.count,
      share.of === 0 ? '–' : `${percent(share)}<span class="note"> of ${share.of}</span>`,
    );
  return `<h3 id="${id}">${title}</h3>
<table class="funnel" aria-labelledby="${id}">
<thead><tr><th scope="col">Step</th><th scope="col">People</th><th scope="col">Share</th></tr></thead>
<tbody>${[
    step(first, f.landed, '–'),
    from('Started a game', f.started),
    from('Partner joined', f.joined),
    from('Took more than one turn', f.turns),
    from('Finished a game', f.finished),
    from('Came back the next day', f.nextDay),
    from('Came back a week later', f.weekLater),
  ].join('')}</tbody>
</table>`;
};

/** The page. Plain HTML with no script. Everything in it is a number or a date, so nothing needs escaping. */
export function metricsPage(r: MetricsReport): string {
  const days = r.days.map((d) => [d.date, d.newPairs, d.played, d.solved] as const);
  const soloDays = r.solo.days.map((d) => [d.date, d.newPeople, d.played, d.cleared] as const);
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
<h2>New people</h2>
${funnel('own', 'Came on their own', 'Opened the site', r.funnel.own)}
${funnel('invited', 'Came from an invite', 'Opened the invite', r.funnel.invited)}
<p>Each step is out of the people who reached the one before it. Both ways of coming back are out of the people who finished a game, once that day is over: exactly one day after their first finished game, and exactly seven. Someone invited has started a game once they join, so their partner is there already. Only people who first opened the site since this was added are here. Someone who opens it in two browsers counts twice.</p>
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
<h2>Games with the bot</h2>
<dl>
${stat('Playing today', r.bot.playedToday, 'people')}
${stat('Playing this week', r.bot.playedThisWeek, 'people, last 7 days')}
${stat('Everyone who has', r.bot.people, 'people')}
${stat('The next day', percent(r.bot.nextDay), outOf(r.bot.nextDay, 'came back'))}
${stat('Any later day', percent(r.bot.anotherDay), outOf(r.bot.anotherDay, 'came back'))}
${stat('Bot games', r.bot.started, `${r.bot.finished} finished`)}
${stat('Solved', percent(r.bot.solved), r.bot.finished === 0 ? 'None finished yet' : outOf(r.bot.solved, 'finished games'))}
${stat('Average turns', r.bot.averageTurns === null ? '–' : r.bot.averageTurns.toFixed(1), 'in solved games')}
</dl>
${table('days', 'Last two weeks', ['New pairs', 'Played', 'Solved'], days)}
<h2>Down to one</h2>
<dl>
${stat('Playing today', r.solo.playedToday, 'people')}
${stat('Playing this week', r.solo.playedThisWeek, 'people, last 7 days')}
${stat('All players', r.solo.people, 'people')}
${stat('The next day', percent(r.solo.nextDay), outOf(r.solo.nextDay, 'came back'))}
${stat('A week later', percent(r.solo.weekLater), outOf(r.solo.weekLater, 'came back'))}
${stat('Any later day', percent(r.solo.anotherDay), outOf(r.solo.anotherDay, 'came back'))}
${stat('Cleared a word', percent(r.solo.clearedAny), r.solo.people === 0 ? 'Nobody has played yet' : outOf(r.solo.clearedAny, 'players'))}
${stat('Words a day', r.solo.wordsPerDay === null ? '–' : r.solo.wordsPerDay.toFixed(1), 'per person playing')}
${stat('Words cleared', r.solo.inOne.of, `${r.solo.inOne.count} in one hint`)}
</dl>
${table('solo-days', 'Down to one, last two weeks', ['New', 'Played', 'Cleared'], soloDays)}
<p>Counts two-phone daily games. Coming back is measured from a pair’s first game, on exactly the next day and exactly seven days later. One-phone and practice games aren’t counted. Extra games appear only under their own heading: someone has tried one once they’ve taken a turn in it, and a person playing with two partners counts once for each. Games with the bot are only under theirs too, counted by person, from the player’s first move. Coming back there means playing the bot again. Someone plays Down to one when they give a hint, and a word counts the first time they clear it, so going back to beat a score isn’t counted.</p>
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
h1, h2, h3 { font-family: Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif; line-height: 1.15; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.125rem; margin-top: 2rem; padding-bottom: 0.5rem; border-bottom: 1px solid var(--rule); }
h3 { font-size: 1rem; margin-top: 1.25rem; }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: 1rem; padding-top: 1rem; }
dt { font-size: 0.875rem; }
.value { font-size: 2.25rem; font-weight: 600; line-height: 1.15; }
.note, p { font-size: 0.875rem; color: var(--muted); }
p { margin-top: 1.5rem; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 0.5rem 0; text-align: right; font-weight: 400; border-bottom: 1px solid var(--rule); }
th:first-child { text-align: left; }
.funnel { margin-top: 0.25rem; }
.funnel td { vertical-align: top; padding-left: 0.75rem; white-space: nowrap; }
.bar { display: block; height: 0.375rem; margin-top: 0.375rem; background: var(--muted); }
thead th { font-size: 0.875rem; color: var(--muted); }
`;
