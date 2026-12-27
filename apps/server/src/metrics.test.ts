import { describe, expect, it } from 'vitest';
import { metricsReport, type BotRow, type GameRow, type SoloRow } from './metrics';
import { metricsPage } from './metrics-page';

const TODAY = '2027-01-20';
const won = (team: string, date: string, turns = 6): GameRow => ({
  team,
  date,
  turns,
  result: 'won',
});
const unfinished = (team: string, date: string): GameRow => ({
  team,
  date,
  turns: null,
  result: null,
});

describe('metricsReport', () => {
  it('has nothing to say before anyone plays', () => {
    const report = metricsReport([], [], TODAY);
    expect(report).toMatchObject({
      pairs: 0,
      nextDay: { count: 0, of: 0 },
      averageTurns: null,
    });
    expect(metricsPage(report)).not.toMatch(/NaN|undefined|null/);
  });

  it('counts new pairs and each pair once a week', () => {
    const report = metricsReport(
      [
        { team: 'a', paired: '2027-01-13' },
        { team: 'b', paired: '2027-01-14' },
        { team: 'c', paired: TODAY },
      ],
      [won('a', '2027-01-13'), won('b', '2027-01-14'), won('b', TODAY), unfinished('c', TODAY)],
      TODAY,
    );
    expect(report).toMatchObject({
      pairs: 3,
      newThisWeek: 2,
      playedToday: 2,
      playedThisWeek: 2,
    });
    expect(report.days).toHaveLength(14);
    expect(report.days[0]).toEqual({ date: TODAY, newPairs: 1, played: 2, solved: 1 });
  });

  it('measures coming back only once the day in question is over', () => {
    const games = [
      // Played the next day and a week later.
      won('a', '2027-01-10'),
      won('a', '2027-01-11'),
      won('a', '2027-01-17'),
      // Never came back.
      won('b', '2027-01-10'),
      // Back after a week, but not the next day; rows in any order.
      won('c', '2027-01-08'),
      won('c', '2027-01-01'),
      // First played yesterday: today could still be their next day.
      won('d', '2027-01-19'),
      // A week after this one's first game is today.
      won('e', '2027-01-13'),
    ];
    const report = metricsReport([], games, TODAY);
    expect(report.nextDay).toEqual({ count: 1, of: 4 });
    expect(report.weekLater).toEqual({ count: 2, of: 3 });
  });

  it('leaves today out of the finish rate, and averages turns over solved games', () => {
    const report = metricsReport(
      [],
      [
        won('a', '2027-01-18', 5),
        won('a', '2027-01-19', 8),
        { team: 'b', date: '2027-01-19', turns: 12, result: 'revealed' },
        unfinished('c', '2027-01-19'),
        unfinished('d', TODAY),
      ],
      TODAY,
    );
    expect(report.finished).toEqual({ count: 3, of: 4 });
    expect(report.solved).toEqual({ count: 2, of: 3 });
    expect(report.averageTurns).toBe(6.5);
  });

  it('counts who has tried extra games, apart from the daily', () => {
    const report = metricsReport([], [], TODAY, [
      { team: 'a', n: 1, played1: 1, played2: 1, finished: 1 },
      { team: 'a', n: 2, played1: 1, played2: 0, finished: 0 },
      { team: 'b', n: 1, played1: 0, played2: 1, finished: 0 },
      // Revealed before anyone took a turn: nobody tried it.
      { team: 'c', n: 1, played1: 0, played2: 0, finished: 1 },
    ]);
    expect(report.extras).toEqual({ people: 3, pairs: 2, games: 3, finished: 1 });
    expect(report.playedThisWeek).toBe(0);
  });

  it('counts Down to one by player, apart from the pairs', () => {
    const day = (player: string, date: string, more: Partial<SoloRow> = {}): SoloRow => ({
      player,
      date,
      played: 1,
      cleared: 0,
      inOne: 0,
      ...more,
    });
    const report = metricsReport(
      [],
      [],
      TODAY,
      [],
      [
        day('a', '2027-01-10', { cleared: 3, inOne: 2 }),
        day('a', '2027-01-11'),
        day('b', '2027-01-11'),
        day('b', TODAY, { cleared: 1 }),
        day('c', '2027-01-19'),
        // First played today, so not yet someone who could have come back.
        day('d', TODAY),
      ],
    );
    expect(report.solo).toMatchObject({
      people: 4,
      playedToday: 2,
      playedThisWeek: 3,
      nextDay: { count: 1, of: 2 },
      weekLater: { count: 0, of: 2 },
      anotherDay: { count: 2, of: 3 },
      clearedAny: { count: 2, of: 4 },
      wordsPerDay: 4 / 6,
      inOne: { count: 2, of: 4 },
    });
    expect(report.solo.days).toHaveLength(14);
    expect(report.solo.days[0]).toEqual({ date: TODAY, newPeople: 1, played: 2, cleared: 1 });
    expect(report.solo.days[9]).toEqual({
      date: '2027-01-11',
      newPeople: 1,
      played: 2,
      cleared: 0,
    });
    expect(report).toMatchObject({ playedThisWeek: 0, nextDay: { count: 0, of: 0 } });
    expect(metricsPage(report)).toContain('2 in one hint');
  });

  it('counts games with the bot by player, apart from the pairs', () => {
    const day = (player: string, date: string, more: Partial<BotRow> = {}): BotRow => ({
      player,
      date,
      started: 1,
      finished: 0,
      solved: 0,
      turns: 0,
      ...more,
    });
    const rows = [
      day('a', '2027-01-10', { started: 3, finished: 2, solved: 2, turns: 15 }),
      // Finished the next day.
      day('a', '2027-01-11', { started: 0, finished: 1, solved: 1, turns: 9 }),
      day('b', '2027-01-19', { finished: 1 }),
      day('c', TODAY),
    ];
    const report = metricsReport([], [], TODAY, [], [], [], [], rows);
    expect(report.bot).toMatchObject({
      people: 3,
      playedToday: 1,
      playedThisWeek: 2,
      nextDay: { count: 1 },
      anotherDay: { count: 1, of: 2 },
      started: 5,
      finished: 4,
      solved: { count: 3, of: 4 },
      averageTurns: 8,
    });
    expect(report).toMatchObject({ playedThisWeek: 0, extras: { games: 0 }, solo: { people: 0 } });
    expect(metricsPage(report)).toContain('3 of 4 finished games');
  });
});
