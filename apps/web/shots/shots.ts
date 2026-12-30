import { test, type Page } from '@playwright/test';
import {
  addPlayer,
  guessWord,
  newParty,
  partyView,
  sendHint,
  startGame,
  type PartyGame,
  type PartyReply,
  type PartyResult,
} from '@two-down/game/party';
import {
  addDays,
  applyMove,
  colorWord,
  newGame,
  partnerOf,
  bestHint,
  teamStats,
  viewFor,
  type GameState,
  type GameSummary,
  type Puzzle,
  type TeamInfo,
} from '@two-down/game';
import {
  finishedGame,
  opened as focused,
  playedBefore,
  SAMPLE,
  settle,
  startBot,
  startSample,
  startTurn,
} from '../e2e/sample';

/**
 * Screenshots of the main screens, light and dark, saved to `shots/out/`.
 * They always show the sample game, never a daily puzzle.
 *
 *   pnpm shots                  every screen
 *   pnpm shots -g guess         one screen, light and dark
 *   pnpm shots -g "guess dark"  one picture
 *   BLOCKS=wood pnpm shots      the same in carved wood
 *   SIZE=382x580 pnpm shots     a page of another size, here a folded iPhone Duo's
 *   SHARP=1 pnpm shots          full phone resolution, for showing to people
 *
 * To picture something new, add a screen below: play to it, then stop.
 */
const screens: Record<string, (page: Page) => Promise<void>> = {
  first: async (page) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Start a game with a friend' }).waitFor();
  },
  solo: async (page) => {
    await openSolo(page);
    await page.keyboard.type('panca');
  },
  solohint: async (page) => {
    await openSolo(page);
    await page.keyboard.type('pancake');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Got it. Now you give the hint' }).waitFor();
    await page.keyboard.type('coast');
  },
  // The partner's blocks going down, once they've had a look at the hint.
  sologuess: async (page) => {
    await openSolo(page);
    await page.keyboard.type('pancake');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Got it. Now you give the hint' }).waitFor();
    await page.keyboard.type('coast');
    await page.keyboard.press('Enter');
    await page.locator('.word-row--coming .tile').nth(2).waitFor();
  },
  solodone: async (page) => {
    await openSolo(page);
    await page.keyboard.type('pancake');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Got it. Now you give the hint' }).waitFor();
    await page.keyboard.type('coast');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: /^That’s the game/ }).waitFor();
  },
  start: async (page) => {
    await playedBefore(page);
    await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
    await page.goto('/');
    await page.getByRole('button', { name: 'Play on one phone' }).waitFor();
  },
  // A one-phone game already going, which has a longer name on the shelf.
  startgoing: async (page) => {
    await startSample(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Continue on one phone' }).waitFor();
  },
  // Nothing more to be had from the hosting today, as someone new and an invited friend find out.
  full: async (page) => {
    await sayFull(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Start a game with a friend' }).click();
    await page.getByRole('alert').waitFor();
  },
  fullinvite: async (page) => {
    await sayFull(page);
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Couldn’t open your invite' }).waitFor();
  },
  // Loading, with blank blocks over what's still on its way.
  startwait: async (page) => {
    await playedBefore(page);
    await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
    await page.route('**/api/teams', () => undefined);
    await page.goto('/');
    await page.locator('.blank--on').first().waitFor();
  },
  statswait: async (page) => {
    await openWithTeam(page);
    await page.route('**/api/team/stats?*', () => undefined);
    await page.getByRole('button', { name: 'Your games' }).click();
    await page.getByRole('button', { name: 'All stats' }).click();
    await page.locator('.blank--on').first().waitFor();
  },
  linkwait: async (page) => {
    await page.route('**/api/join/*', () => undefined);
    await page.goto('/join/sample.invite');
    await page.getByText('Opening your invite').waitFor();
    // Long enough for all four letters to have dropped.
    await page.waitForTimeout(1500);
  },
  startteam: async (page) => {
    await openWithTeam(page);
  },
  // Two partners: Sam, whose game is next, and Alex, who's waiting for a move.
  partners: async (page) => {
    await openWithPartners(page);
    await page.locator('.who-turn').waitFor();
  },
  // It's Sam's move, on a phone that has played Down to one.
  partnerstheirs: async (page) => {
    await soloScores(page);
    await openWithPartners(page);
    await page.route('**/api/team/today?*', (route) =>
      route.fulfill({
        json: {
          date: SAMPLE.date,
          view: route.request().url().includes('team=other') ? viewFor(opened, 2) : LIVE_VIEW,
          yesterday: null,
          extra: null,
        },
      }),
    );
    await page.reload();
    await page.getByRole('button', { name: 'See your game' }).waitFor();
  },
  // Two invites still open, told apart by the hint each went out with.
  openinvites: async (page) => {
    await openWithPartners(page);
    const open = (id: string, word: string) => ({
      ...TEAM,
      id,
      names: { 1: null, 2: 'Maya' },
      invite: `${id}.invite`,
      hint: { word, colors: [] },
    });
    await page.route('**/api/teams', (route) =>
      route.fulfill({ json: [TEAM, open('one', 'hare'), open('two', 'hold')] }),
    );
    await page.reload();
    await page.getByRole('radio', { name: 'HOLD invite' }).waitFor();
  },
  // With today's puzzle already played with someone else, a partner's game has words of its own.
  partnersown: async (page) => {
    await openWithPartners(page);
    await page.getByRole('radio', { name: 'Alex' }).check();
    await page.getByText('Extra game, 6 letters each').waitFor();
  },
  // Alex's game from yesterday can still be finished, so the card opens up with a way into it.
  partnersyesterday: async (page) => {
    await openWithPartners(page);
    await page.route('**/api/team/today?team=other', (route) =>
      route.fulfill({
        json: {
          date: SAMPLE.date,
          view: null,
          yesterday: played.ok
            ? { date: addDays(SAMPLE.date, -1), view: viewFor(played.state, 2) }
            : null,
          extra: null,
        },
      }),
    );
    await page.getByRole('radio', { name: 'Alex' }).check();
    await page.getByRole('button', { name: 'Finish yesterday’s game' }).waitFor();
    await page.waitForTimeout(500);
  },
  // On your own, with the bot picked as the partner.
  botstart: async (page) => {
    await openWithTeam(page);
    await startBot(page, BOT_TURNS);
    await page.reload();
    await page.getByRole('radio', { name: 'Bot' }).check();
    await page.getByRole('heading', { name: 'Your turn' }).waitFor();
  },
  // Its turn, with some of its hint down.
  botturn: async (page) => {
    await openBotGame(page, BOT_TURNS.slice(0, 1));
    await page.waitForTimeout(3300);
  },
  // The start screen while it's the bot's turn.
  botwaiting: async (page) => {
    await openWithTeam(page);
    await startBot(page, BOT_TURNS.slice(0, 1));
    await page.reload();
    await page.getByRole('radio', { name: 'Bot' }).check();
    await page.getByRole('heading', { name: 'Bot’s turn' }).waitFor();
  },
  // It couldn't get its word from that, and there's no one left to give a hint to.
  botpassed: async (page) => {
    await openBotGame(page, BOT_TURNS);
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('dolphin');
    await page.keyboard.press('Enter');
    await page.getByText('Bot passed. Give another hint.', { exact: true }).waitFor();
    await page.waitForTimeout(1500);
  },
  botresults: async (page) => {
    await openBotGame(page, [
      ...BOT_TURNS,
      { kind: 'hint', seat: 1, word: 'starve', colors: colorWord('starve', 'harvest') },
      { kind: 'guess', seat: 2, guess: 'harvest', correct: true },
    ]);
    await page.keyboard.type('dolphin');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
    await page.waitForTimeout(1500);
  },
  extra: async (page) => {
    await openWithTeam(page, { extra: { open: null, left: 5 } }, SOLVED_VIEW);
    await page.getByRole('button', { name: 'See the daily' }).waitFor();
  },
  // Another game going, with the way back to the day's results beside it.
  extragoing: async (page) => {
    const extra = played.ok && {
      ...viewFor(played.state, 2),
      lengths: { 1: 6, 2: 6 },
      turns: [],
    };
    await openWithTeam(page, { extra: { open: 1, left: 4 } }, SOLVED_VIEW);
    await page.route('**/api/team/today?*', (route) =>
      route.fulfill({
        json: { date: SAMPLE.date, daily: true, view: SOLVED_VIEW, yesterday: null, extra },
      }),
    );
    await page.reload();
    await page.getByRole('button', { name: 'See the daily' }).waitFor();
    await page.getByText('6 letters each').waitFor();
  },
  extradone: async (page) => {
    await openWithTeam(page, { extra: { open: null, left: 0 } }, SOLVED_VIEW);
  },
  signup: async (page) => {
    await openSignUp(page);
  },
  signupsent: async (page) => {
    await openSignUp(page);
    await page.getByLabel('Email').fill('sam@example.com');
    await page.getByRole('button', { name: 'Notify me' }).click();
    await page.getByRole('heading', { name: 'Check your inbox' }).waitFor();
  },
  menu: async (page) => {
    await openWithTeam(page);
    await page.getByRole('button', { name: 'Menu' }).click();
  },
  howto: async (page) => {
    await openWithTeam(page);
    await page.getByRole('button', { name: 'How to play' }).click();
  },
  ...Object.fromEntries(
    [2, 3, 4, 5].map((step) => [
      `howto${step}`,
      async (page: Page) => {
        await openWithTeam(page);
        await page.getByRole('button', { name: 'How to play' }).click();
        for (let at = 1; at < step; at++) await page.getByRole('button', { name: 'Next' }).click();
      },
    ]),
  ),
  // Every game with Sam, and one of them opened.
  games: async (page) => {
    await openGames(page);
  },
  // The same list while it's Sam's move, so the button above it is the plain one.
  gamestheirs: async (page) => {
    await openWithTeam(page, {}, LIVE_VIEW);
    await page.getByRole('button', { name: 'Your games' }).click();
    await page.getByRole('button', { name: 'See your game' }).waitFor();
  },
  // Scrolled down, with the way back still there over what's gone under it.
  gamesscrolled: async (page) => {
    await openGames(page);
    await page.mouse.wheel(0, 320);
    await page.locator('.screen-bar[data-scrolled]').waitFor();
  },
  gameswait: async (page) => {
    await openWithTeam(page);
    await page.route('**/api/team/stats?*', () => undefined);
    await page.route('**/api/team/games?*', () => undefined);
    await page.getByRole('button', { name: 'Your games' }).click();
    await page.locator('.game-card .blank--on').first().waitFor();
  },
  pastgame: async (page) => {
    await openGames(page);
    await page.getByRole('button', { name: /^Thu, Dec 17/ }).click();
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
  },
  stats: async (page) => {
    await openStats(page);
    await page.getByRole('heading', { name: 'Sam & Maya' }).waitFor();
  },
  // One game in, with a row's counts showing.
  statsfirst: async (page) => {
    await openStats(page, wins([6]));
    await page.getByRole('button', { name: /^Turn 5:/ }).tap();
  },
  // A year in: each row is one block, on the same scale.
  statsyear: async (page) => {
    await openStats(page, yearOfWins());
    await page.getByRole('button', { name: /^Turn 5:/ }).tap();
  },
  hintstats: async (page) => {
    await openStats(page);
    await page.getByRole('table', { name: 'Each of you' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      scrollTo(0, document.body.scrollHeight);
    });
  },
  teams: async (page) => {
    await openWithTeam(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Your team' }).click();
    await page.getByRole('button', { name: 'Leave this team' }).click();
  },
  cancelinvite: async (page) => {
    await openWithTeam(page, {
      names: { 1: 'Sam', 2: null },
      seat: 1,
      invite: 'sample.invite',
      hint: OPENING_HINT,
    });
    await page.routeWebSocket(/\/api\/room/, () => undefined);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Your team' }).click();
    await page.getByRole('button', { name: 'Cancel this invite' }).waitFor();
  },
  practice: async (page) => {
    await openWithTeam(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Practice game' }).click();
    await page.getByRole('heading', { name: 'Practice', exact: true }).waitFor();
  },
  invite: async (page) => {
    await openWithTeam(page, {
      seat: 1,
      names: { 1: 'Sam', 2: null },
      invite: 'sample.invite',
      shortCode: { code: 'HARE', expiresAt: Date.parse(`${SAMPLE.date}T23:00:00`) },
    });
    await page.routeWebSocket(/\/api\/room/, () => undefined);
    await page.getByRole('button', { name: 'Invite your partner' }).click();
    await page.getByRole('heading', { name: 'Invite your partner' }).waitFor();
  },
  // The same with the code for someone in the room, and as it is on a phone with a share sheet.
  invitecode: async (page) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
    });
    await screens.invite?.(page);
    await page.getByRole('button', { name: 'Same room? Use a code' }).click();
    await page.getByText('Works for 10 minutes.').waitFor();
  },
  inviteshare: async (page) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
    });
    await screens.invite?.(page);
  },
  code: async (page) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Join with a code' }).click();
    await page.getByRole('heading', { name: 'Join with a code' }).waitFor();
    await page.getByLabel('The 4 letters on your partner’s phone').fill('HAR');
  },
  appcode: async (page) => {
    await openWithTeam(page);
    await page.route('**/api/teams/code', (route) =>
      route.fulfill({
        json: { code: 'BKTRMP', expiresAt: Date.parse(`${SAMPLE.date}T23:00:00`) },
      }),
    );
    await openTeams(page);
    await page.getByRole('button', { name: 'Get a code for the app' }).click();
    await page.getByText('Works once').scrollIntoViewIfNeeded();
  },
  appteams: async (page) => {
    await inHomeScreenApp(page);
    await openWithTeam(page);
    await openTeams(page);
  },
  bringteams: async (page) => {
    await inHomeScreenApp(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Already playing in your browser?' }).click();
    await page.getByLabel('or 6 from your browser').fill('BKTRM');
  },
  appfirst: async (page) => {
    await inHomeScreenApp(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Already playing in your browser?' }).waitFor();
  },
  setup: async (page) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Same room? One phone' }).click();
    await page.getByRole('heading', { name: 'Who’s playing?' }).waitFor();
  },
  sendlink: async (page) => {
    await openFirstHint(page);
    await page.getByRole('button', { name: 'Just send a link' }).click();
    await page.getByRole('heading', { name: 'Start a game with a friend' }).waitFor();
  },
  revealed: async (page) => {
    await playThreeHints(page);
    await page.getByRole('button', { name: 'Stuck? Reveal the words' }).click();
    await page.getByRole('button', { name: 'Reveal' }).click();
    await page.getByRole('heading', { name: 'The words were…' }).waitFor();
  },
  // A player's first turn, which says what a turn is, and the menu's How to play over it.
  turn: async (page) => {
    await startSample(page);
    await startTurn(page, 'Sam');
  },
  turnmenu: async (page) => {
    await startSample(page);
    await startTurn(page, 'Sam');
    await page.getByRole('button', { name: 'Menu' }).click();
  },
  turnhowto: async (page) => {
    await startSample(page);
    await startTurn(page, 'Sam');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'How to play' }).click();
  },
  // The first pass, before anyone has moved.
  handofffirst: async (page) => {
    await startSample(page);
  },
  handoff: async (page) => {
    await startSample(page);
    await play(page, 'Sam', 'hare');
    await page.getByRole('heading', { name: 'Pass the phone to Maya' }).waitFor();
  },
  // Passing the phone after a guess, right and wrong.
  handoffsolved: async (page) => {
    await playThreeHints(page);
    await guess(page, 'Maya', 'harvest');
    await page.getByRole('heading', { name: 'Pass the phone to Sam' }).waitFor();
  },
  handoffmiss: async (page) => {
    await playThreeHints(page);
    await guess(page, 'Maya', 'harness');
    await page.getByRole('heading', { name: 'Pass the phone to Sam' }).waitFor();
  },
  hint: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.keyboard.type('polish');
  },
  missed: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harness');
    await page.keyboard.press('Enter');
    await startTurn(page, 'Sam');
    await page.keyboard.type('dol');
  },
  ownmiss: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harness');
    await page.keyboard.press('Enter');
    await play(page, 'Sam', 'vest');
    await startTurn(page, 'Maya');
  },
  // Maya has solved, so Sam can wait for another hint.
  pass: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harvest');
    await page.keyboard.press('Enter');
    await startTurn(page, 'Sam');
  },
  // A win with a pass in it, which the score and the share card leave out.
  passresults: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harvest');
    await page.keyboard.press('Enter');
    await startTurn(page, 'Sam');
    await page.getByRole('button', { name: 'Pass', exact: true }).click();
    await play(page, 'Maya', 'spin');
    await play(page, 'Sam', 'dolphin');
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
  },
  win: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harvest');
    await page.keyboard.press('Enter');
    await play(page, 'Sam', 'dolphin');
    await page.locator('.win--met').waitFor();
    // The words knock apart and come to rest.
    await page.waitForTimeout(500);
  },
  // The partner turned down revealing the words.
  keptplaying: async (page) => {
    await openWithTeam(page, {}, LIVE_VIEW);
    await page.routeWebSocket(/\/api\/room/, (ws) => {
      for (const revealAsk of [2, null]) {
        ws.send(
          JSON.stringify({
            type: 'view',
            date: SAMPLE.date,
            view: LIVE_VIEW,
            team: { names: TEAM.names, online: { 1: true, 2: true } },
            revealAsk,
            notified: false,
          }),
        );
      }
    });
    await page.getByRole('button', { name: 'Play with Sam' }).click();
    await page.locator('.notice', { hasText: 'keep playing' }).waitFor();
  },
  results: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harvest');
    await page.keyboard.press('Enter');
    await play(page, 'Sam', 'dolphin');
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
  },
  resultsteam: async (page) => {
    await openWithTeam(page, { extra: { open: null, left: 5 } }, SOLVED_VIEW);
    await page.routeWebSocket(/\/api\/room/, (ws) => {
      ws.send(
        JSON.stringify({
          type: 'view',
          date: SAMPLE.date,
          view: SOLVED_VIEW,
          team: { names: TEAM.names, online: { 1: true, 2: true } },
          revealAsk: null,
          notified: false,
        }),
      );
    });
    await page.getByRole('button', { name: 'See the daily' }).click();
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
    await page.getByRole('region', { name: /first tomorrow$/ }).scrollIntoViewIfNeeded();
  },
  // The partner leaves the team while the results are up.
  resultsleft: async (page) => {
    await openWithTeam(page, { extra: { open: null, left: 5 } }, SOLVED_VIEW);
    const alone = { ...TEAM, names: { ...TEAM.names, [partnerOf(TEAM.seat)]: null } };
    await page.route('**/api/teams', (route) => route.fulfill({ json: [alone] }));
    await page.routeWebSocket(/\/api\/room/, (ws) => {
      const tell = (names: TeamInfo['names']) => {
        ws.send(
          JSON.stringify({
            type: 'view',
            date: SAMPLE.date,
            view: SOLVED_VIEW,
            team: { names, online: { 1: true, 2: true } },
            revealAsk: null,
            notified: false,
          }),
        );
      };
      tell(TEAM.names);
      setTimeout(() => {
        tell(alone.names);
      }, 1000);
    });
    await page.getByRole('button', { name: 'See the daily' }).click();
    await page.getByRole('region', { name: /left the team$/ }).scrollIntoViewIfNeeded();
  },
  // An invite's game, over, with today's puzzle still to play.
  resultsinvite: async (page) => {
    await openWithTeam(page, { extra: { open: 1, left: 5, today: true } }, null);
    await page.routeWebSocket(/\/api\/room/, (ws) => {
      ws.send(
        JSON.stringify({
          type: 'view',
          date: SAMPLE.date,
          view: SOLVED_VIEW,
          team: { names: TEAM.names, online: { 1: true, 2: true } },
          revealAsk: null,
          notified: false,
          extra: 1,
          invite: true,
        }),
      );
    });
    await page.getByRole('button', { name: 'Play with Sam' }).click();
    await page.getByRole('heading', { name: 'Solved together' }).waitFor();
    await page.getByRole('region', { name: 'The daily is open' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      scrollTo(0, document.body.scrollHeight);
    });
  },
  inapp: async (page) => {
    await page.addInitScript(() => {
      const ua = `${navigator.userAgent} Reddit/2026.1`;
      Object.defineProperty(navigator, 'userAgent', { get: () => ua });
    });
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Sam', name: null, practice: false } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Sam invited you' }).waitFor();
  },
  firsthint: async (page) => {
    await openFirstHint(page);
  },
  sendhint: async (page) => {
    await openFirstHint(page);
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Now send it' }).waitFor();
    await page.getByLabel('Your name').fill('Sam');
  },
  hintsent: async (page) => {
    await openFirstHint(page);
    await page.route('**/api/team', (route) => route.fulfill({ json: OPENED_TEAM }));
    // The sample team isn't on the server, so its game room stays quiet.
    await page.routeWebSocket(/\/api\/room/, () => undefined);
    await page.keyboard.press('Enter');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Send to a friend' }).click();
    await page.getByRole('heading', { name: 'Your hint is on its way' }).waitFor();
  },
  // The end of a solo round played while that hint waits, then once the friend has joined.
  solowaiting: async (page) => {
    await screens.hintsent?.(page);
    await finishSolo(page);
  },
  solojoined: async (page) => {
    await screens.hintsent?.(page);
    const names = { 1: 'Sam', 2: 'Maya' };
    let join: () => void = () => undefined;
    await page.routeWebSocket(/\/api\/room/, (ws) => {
      join = () => {
        ws.send(
          JSON.stringify({
            type: 'view',
            date: SAMPLE.date,
            view: LIVE_VIEW,
            team: { names, online: { 1: true, 2: true } },
            revealAsk: null,
            notified: false,
          }),
        );
      };
    });
    await finishSolo(page);
    await page.route('**/api/teams', (route) =>
      route.fulfill({ json: [{ ...TEAM, id: OPENED_TEAM.id, seat: 1, names }] }),
    );
    join();
    await page.getByRole('heading', { name: 'Maya joined' }).waitFor();
  },
  hintinvite: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Sam', name: null, hint: OPENING_HINT, length: 7 } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Sam left you a hint' }).waitFor();
  },
  // A link with no hint in it, opened by someone new.
  linkinvite: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Alex', name: null, seat: 2 } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Alex invited you' }).waitFor();
  },
  // Invites opened by someone who has a partner already, with a hint and without.
  partnerinvite: async (page) => {
    await openWithTeam(page);
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Alex', name: null, hint: OPENING_HINT, length: 7 } }),
    );
    await page.goto('/hint/sample.invite');
    await page.getByRole('heading', { name: 'Alex left you a hint' }).waitFor();
  },
  partnerlink: async (page) => {
    await openWithTeam(page);
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Alex', name: null } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Alex invited you' }).waitFor();
  },
  takenlink: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ status: 410, json: { error: 'Used', from: 'Sam', taken: true } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Someone got here first' }).waitFor();
  },
  // A partner's link into a game, in a browser that isn't on the team.
  nothere: async (page) => {
    await page.route('**/api/teams', (route) => route.fulfill({ json: [] }));
    await page.goto('/play/sample');
    await page.getByRole('heading', { name: 'Your game isn’t saved here' }).waitFor();
  },
  firstturn: async (page) => {
    await openFirstTurn(page);
  },
  firstturnhint: async (page) => {
    await openFirstTurn(page);
    await page.keyboard.type('hold');
  },
  signhint: async (page) => {
    await openFirstTurn(page);
    await page.keyboard.type('hold');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Send it to Sam' }).waitFor();
    await page.getByLabel('Your name').fill('Maya');
  },
  // A new player's second turn: the question, then each answer to it.
  secondturn: async (page) => {
    await openSecondTurn(page);
  },
  secondturnhint: async (page) => {
    await openSecondTurn(page);
    await page.getByRole('button', { name: 'Give Sam another hint' }).click();
    await focused(page, 'Give Sam another hint');
    await page.keyboard.type('polar');
  },
  secondturnguess: async (page) => {
    await openSecondTurn(page);
    await page.getByRole('button', { name: 'Guess my word' }).click();
    await focused(page, 'What’s your word?');
    await page.keyboard.type('harves');
  },
  firstturnwait: async (page) => {
    await joinFromLink(page);
  },
  expiredlink: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ status: 410, json: { error: 'Expired', from: 'Sam' } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'Sam’s link has expired' }).waitFor();
  },
  waiting: async (page) => {
    await openLive(page);
    await page.keyboard.type('polar');
  },
  // Long names on the narrowest phone.
  longnames: async (page) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openLive(page, 'Christopher');
  },
  longname: async (page) => {
    await openLive(page, 'Christopher');
  },
  homescreen: async (page) => {
    await openLive(page);
    await page.getByRole('button', { name: 'Notify me when Sam plays' }).click();
    await page.getByRole('heading', { name: 'Know when it’s your turn' }).waitFor();
  },
  yesterday: async (page) => {
    await startLive(page, addDays(SAMPLE.date, 1));
    await page.getByRole('button', { name: /yesterday’s game$/ }).waitFor();
  },
  about: async (page) => {
    await page.goto('/about');
    await page.getByRole('heading', { name: 'About 2 Down' }).waitFor();
  },
  privacy: async (page) => {
    await page.goto('/privacy');
    await page.getByRole('heading', { name: 'Privacy' }).waitFor();
  },
  leaveteam: async (page) => {
    await openWithTeam(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Your team' }).click();
    await page.getByRole('button', { name: 'Leave this team' }).click();
  },
  notfound: async (page) => {
    await page.goto('/nowhere');
    await page.getByRole('heading', { name: 'Page not found' }).waitFor();
  },
  badlink: async (page) => {
    await page.goto('/join/%E0%A4%A');
    await page.getByRole('heading', { name: 'This link doesn’t work' }).waitFor();
  },
  ownlink: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({ json: { from: 'Sam', name: null, seat: 2, own: true } }),
    );
    await page.goto('/join/sample.invite');
    await page.getByRole('heading', { name: 'This is your own invite' }).waitFor();
  },
  // The same with a hint in it, as it usually has.
  ownhint: async (page) => {
    await page.route('**/api/join/*', (route) =>
      route.fulfill({
        json: { from: 'Sam', name: null, seat: 2, own: true, hint: OPENING_HINT },
      }),
    );
    await page.goto('/hint/sample.invite');
    await page.getByRole('heading', { name: 'This is your own invite' }).waitFor();
  },
  downtoone: async (page) => {
    await page.goto('/down-to-one');
    await page.getByRole('heading', { level: 1 }).waitFor();
  },
  countdown: async (page) => {
    await countDown(page, ['thread']);
    await page.keyboard.type('phon');
  },
  countdowndone: async (page) => {
    await countDown(page, ['thread', 'phone']);
    await page.getByRole('heading', { name: /^Down to one/ }).waitFor();
  },
  downtonew: async (page) => {
    await page.goto('/down-to-one');
    await page.getByText(/^Give hints until only DOLPHIN fits/).waitFor();
  },
  offlimits: async (page) => {
    await page.goto('/down-to-one/5');
    await page.getByText(/^Off limits/).waitFor();
  },
  newbest: async (page) => {
    await soloScores(page);
    await page.goto('/down-to-one/1');
    await page.getByText('To beat: 1 hint, 7 letters.').waitFor();
    await page.keyboard.type('hold');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'New best!' }).waitFor();
  },
  library: async (page) => {
    await soloScores(page);
    await page.goto('/down-to-one/words');
    await page.getByRole('heading', { name: 'Your words' }).waitFor();
  },
  libraryword: async (page) => {
    await soloScores(page);
    await page.goto('/down-to-one/words/1');
    await page.getByRole('heading', { name: '1 hint, 7 letters' }).waitFor();
  },
  solonew: async (page) => {
    await openWithTeam(page);
    await page.getByText('A word game for one').waitFor();
  },
  solorow: async (page) => {
    await soloScores(page);
    await openWithTeam(page);
    await page.getByRole('heading', { name: 'Down to one' }).waitFor();
  },
  solowait: async (page) => {
    await soloScores(page);
    await openWithTeam(page, { waiting: false }, viewFor(opened, 2));
    await page.getByRole('button', { name: 'See your game' }).waitFor();
  },
  // A game in the lab, on both players' phones. Its letters are different every time.
  bothsides: async (page) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto('/lab/same-letter/both');
    const left = page.frameLocator('iframe[title^="Left"]');
    const right = page.frameLocator('iframe[title^="Right"]');
    const letter = (phone: typeof left, n: number) =>
      phone.getByRole('group', { name: 'Letters' }).getByRole('button').nth(n);
    await letter(left, 0).click();
    await right.getByText('Left has picked. Your turn.').waitFor();
    await letter(right, 3).click();
    await letter(left, 1).click();
    await right.getByText('Left has picked. Your turn.').waitFor();
    // The blocks land inside the frames, where `settle` doesn't look.
    await page.waitForTimeout(700);
  },
  whatfits: async (page) => {
    await page.goto('/lab/what-fits/2');
    await page.getByRole('heading', { name: '3 words are possible' }).waitFor();
    await page.keyboard.type('knights');
    await page.keyboard.press('Enter');
    await page.getByText('1 of 3 so far.').waitFor();
  },
  guess: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('harv');
  },
  partnersword: async (page) => {
    await playThreeHints(page);
    await startTurn(page, 'Maya');
    await page.getByRole('button', { name: /^Guess your word/ }).focus();
    await page.keyboard.type('dolphin');
    await page.keyboard.press('Enter');
    await page.getByRole('alert').waitFor();
  },
  lab: async (page) => {
    await page.goto('/lab');
    await page.getByRole('heading', { name: 'Lab' }).waitFor();
  },
  party: async (page) => {
    await page.goto('/lab/party');
    await page.getByRole('heading', { name: 'Hint party' }).waitFor();
  },
  partylobby: async (page) => {
    await openParty(page, PARTY, 1);
  },
  partyhint: async (page) => {
    await openParty(page, partyHints(), 2);
    await page.getByRole('heading', { name: 'Give Sam a hint' }).waitFor();
    await page.keyboard.type('polish');
  },
  partywait: async (page) => {
    await openParty(page, partyHints('polish', 'hold'), 2);
  },
  partyguess: async (page) => {
    await openParty(page, partyMissed(), 1);
    await page.getByRole('heading', { name: 'What’s the word?' }).waitFor();
    await page.keyboard.type('dolp');
  },
  partywatch: async (page) => {
    await openParty(page, partyMissed(), 4);
  },
  partyround: async (page) => {
    await openParty(page, moved(guessWord(partyMissed(), 1, 'dolphin', PARTY_WORDS)), 2);
  },
  partyover: async (page) => {
    const { players } = PARTY;
    const scores = [2, 4, 1, 3, 2];
    await openParty(
      page,
      {
        ...PARTY,
        phase: 'over',
        players: players.map((p, i) => ({ ...p, score: scores[i] ?? 0 })),
      },
      2,
    );
  },
};

/** The sample game as Sam opens it. */
const opened = newGame(
  { words: [SAMPLE.words[0], SAMPLE.words[1]] as unknown as Puzzle['words'] },
  { firstSeat: 1, maxTurns: null },
);
const HINT = 'stove';
const played = applyMove(opened, 1, { kind: 'hint', word: HINT }, { isWord: () => true });
const OPENING_HINT = { word: HINT, colors: colorWord(HINT, SAMPLE.words[1]?.word ?? '') };
const OPENED_TEAM = {
  id: 'sample',
  seat: 1,
  names: { 1: 'Sam', 2: null },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: 'sample.invite',
  shortCode: null,
  hint: OPENING_HINT,
};

/** The sample game on Maya's phone, after a hint each, with Sam away. */
const answered =
  played.ok && applyMove(played.state, 2, { kind: 'hint', word: 'hold' }, { isWord: () => true });
const LIVE_VIEW = viewFor(answered && answered.ok ? answered.state : opened, 2);

/** The same a turn later, with a second hint from Sam, on a phone where Maya hasn't chosen yet. */
async function openSecondTurn(page: Page) {
  const next =
    answered &&
    answered.ok &&
    applyMove(answered.state, 1, { kind: 'hint', word: 'hare' }, { isWord: () => true });
  await startLive(page, SAMPLE.date, 'Sam', next && next.ok ? viewFor(next.state, 2) : LIVE_VIEW);
  await page.getByRole('button', { name: 'Play with Sam' }).click();
  await page.getByRole('heading', { name: 'Do you know your word?' }).waitFor();
}

/** Sam's invite as a friend who has never played answers it, before they join. */
async function openFirstTurn(page: Page) {
  await page.route('**/api/join/*', (route) =>
    route.fulfill({ json: { from: 'Sam', name: null, hint: OPENING_HINT, length: 7 } }),
  );
  await page.route('**/api/join/*/turn*', (route) => {
    const tried = route.request().url().includes('hint=');
    const state = tried && answered && answered.ok ? answered.state : played.ok && played.state;
    return route.fulfill({ json: { puzzle: 'extra-1', view: viewFor(state || opened, 2) } });
  });
  await page.goto('/join/sample.invite');
  await page.getByRole('button', { name: 'Play with Sam' }).click();
  await page.locator('.turn').waitFor();
}

/** A plain link, opened by a friend who has never played, on a day when Sam goes first. */
async function joinFromLink(page: Page) {
  const names = { 1: 'Sam', 2: 'Maya' };
  const team = { ...OPENED_TEAM, seat: 2, names, invite: null, hint: undefined };
  await page.route('**/api/join/*', (route) =>
    route.fulfill({ json: { from: 'Sam', name: null } }),
  );
  await page.route('**/api/join', (route) => route.fulfill({ json: team }));
  await page.routeWebSocket(/\/api\/room/, (ws) => {
    ws.send(
      JSON.stringify({
        type: 'view',
        date: SAMPLE.date,
        view: viewFor(opened, 2),
        team: { names, online: { 1: true, 2: true } },
        revealAsk: null,
        notified: false,
      }),
    );
  });
  await page.goto('/join/sample.invite');
  await page.getByLabel('Your name').fill('Maya');
  await page.getByRole('button', { name: 'Join Sam' }).click();
  await page.locator('.turn').waitFor();
}

/** The sample game on Maya's phone, solved by both. */
const SOLVED_VIEW = viewFor(
  (['harvest', 'dolphin'] as const).reduce(
    (state, word, i) => {
      const next = applyMove(
        state,
        i === 0 ? 2 : 1,
        { kind: 'guess', word },
        { isWord: () => true },
      );
      return next.ok ? next.state : state;
    },
    played.ok ? played.state : opened,
  ),
  2,
);

/** The start screen on `day`, for a team whose game on the sample day is unfinished. */
async function startLive(page: Page, day: string, sam = 'Sam', today = LIVE_VIEW) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await page.clock.setFixedTime(new Date(`${day}T08:00:00`));
  const names = { 1: sam, 2: 'Maya' };
  const team = { ...OPENED_TEAM, seat: 2, names, today: day, invite: null, hint: undefined };
  const isToday = day === SAMPLE.date;
  await page.route('**/api/teams', (route) => route.fulfill({ json: [team] }));
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: {
        date: day,
        view: isToday ? today : null,
        yesterday: isToday ? null : { date: SAMPLE.date, view: LIVE_VIEW },
        extra: null,
      },
    }),
  );
  await page.routeWebSocket(/\/api\/room/, (ws) => {
    ws.send(
      JSON.stringify({
        type: 'view',
        date: SAMPLE.date,
        view: isToday ? today : LIVE_VIEW,
        team: { names, online: { 1: false, 2: true } },
        revealAsk: null,
        notified: false,
      }),
    );
  });
  await page.goto('/');
}

async function openLive(page: Page, sam = 'Sam') {
  await startLive(page, SAMPLE.date, sam);
  await page.getByRole('button', { name: `Play with ${sam}` }).click();
  await page.getByRole('heading', { name: `${sam}’s turn` }).waitFor();
}

const TEAM: TeamInfo = {
  id: 'sample',
  seat: 2,
  names: { 1: 'Sam', 2: 'Maya' },
  today: SAMPLE.date,
  hasPuzzle: true,
  invite: null,
  shortCode: null,
};
const wins = (days: number[]): GameSummary[] =>
  days.map((turns, i) => ({
    date: `2026-12-${String(i + 4).padStart(2, '0')}`,
    result: 'won',
    turns,
    solvedOn: { 1: turns, 2: turns - 1 },
    misses: { 1: i % 3, 2: 0 },
    hints: { 1: i % 4 === 0 ? 1 : 2, 2: i % 6 === 0 ? 1 : 2 },
    best: { seat: i % 5 < 2 ? 1 : 2, steps: i === 9 ? 7 : 5 },
  }));

/** 365 games, with each player's solves spread around turn 5 or 6. */
const yearOfWins = (): GameSummary[] => {
  const spread = (counts: number[]) => counts.flatMap((n, i) => Array<number>(n).fill(i + 2));
  const mine = spread([9, 31, 68, 104, 80, 45, 18, 6, 4]);
  const theirs = spread([13, 38, 76, 95, 75, 40, 17, 8, 3]);
  return mine.map((turn, i) => ({
    date: addDays('2025-12-19', i),
    result: 'won',
    turns: Math.max(turn, theirs[i] ?? 0),
    solvedOn: { 1: theirs[i] ?? null, 2: turn },
    misses: { 1: i % 3, 2: i % 4 },
    hints: { 1: i % 4 === 0 ? 1 : 2, 2: i % 6 === 0 ? 1 : 2 },
    best: { seat: i % 2 === 0 ? 1 : 2, steps: 5 },
  }));
};

const GAMES = [
  finishedGame('2026-12-18', ['jacket', 'wooden'], 7, { extra: 2 }),
  finishedGame('2026-12-18', ['dolphin', 'harvest'], 3),
  finishedGame('2026-12-17', ['surgeon', 'breathe'], 5),
  finishedGame('2026-12-16', ['founder', 'content'], 7, { revealed: true }),
  finishedGame('2026-12-15', ['trustee', 'freedom'], 8),
  finishedGame('2026-12-14', ['fastest', 'trailer'], 6),
  finishedGame('2026-12-13', ['countess', 'relative'], 10),
];

/** The start screen on a phone that's on a team, one hint into today's sample game. */
async function openWithTeam(
  page: Page,
  team: Partial<TeamInfo> = {},
  view = played.ok ? viewFor(played.state, 2) : null,
) {
  await playedBefore(page);
  await page.clock.setFixedTime(new Date(`${SAMPLE.date}T08:00:00`));
  const t = { ...TEAM, ...team };
  await page.route('**/api/teams', (route) => route.fulfill({ json: [t] }));
  await page.route('**/api/practice', (route) =>
    route.fulfill({ json: { unlocked: true, games: [{ ...TEAM, id: 'extra', practice: true }] } }),
  );
  await page.route('**/api/team/today?*', (route) =>
    route.fulfill({
      json: {
        date: SAMPLE.date,
        view,
        yesterday: null,
        extra: null,
      },
    }),
  );
  await page.route('**/api/team/stats?*', (route) =>
    route.fulfill({
      json: {
        ...teamStats(wins([7, 6, 8, 5, 6, 7, 6, 9, 6, 5, 7, 6, 4, 6]), SAMPLE.date),
        bestHint: { ...bestHint(played.ok ? played.state.turns : []), answer: 'harvest' },
      },
    }),
  );
  await page.route('**/api/team/games?*', (route) =>
    route.fulfill({ json: { games: GAMES, more: '2026-12-13' } }),
  );
  await page.goto('/');
  await page.getByText('Playing with').waitFor();
}

/** The list of games with Sam. */
async function openGames(page: Page) {
  await openWithTeam(page, { extra: { open: null, left: 5 } }, SOLVED_VIEW);
  await page.getByRole('button', { name: 'Your games' }).click();
  await page.getByRole('button', { name: /^Today, extra game/ }).waitFor();
}

async function openStats(page: Page, games?: GameSummary[]) {
  await openGames(page);
  if (games) {
    await page.route('**/api/team/stats?*', (route) =>
      route.fulfill({ json: { ...teamStats(games, SAMPLE.date), bestHint: null } }),
    );
  }
  await page.getByRole('button', { name: 'All stats' }).click();
}

/** The start screen of someone with two partners, who has played today's puzzle with Sam. */
async function openWithPartners(page: Page) {
  await openWithTeam(page, { waiting: false }, SOLVED_VIEW);
  await page.route('**/api/teams', (route) =>
    route.fulfill({
      json: [
        { ...TEAM, waiting: false, extra: { open: null, left: 5 } },
        { ...TEAM, id: 'other', names: { 1: 'Alex', 2: 'Maya' }, waiting: true },
      ],
    }),
  );
  await page.route('**/api/team/today?team=other', (route) =>
    route.fulfill({
      json: { date: SAMPLE.date, view: null, daily: false, yesterday: null, extra: null },
    }),
  );
  await page.reload();
  await page.getByRole('radio', { name: 'Alex' }).waitFor();
}

/** The email sign-up, for a pair who've played every extra game. */
async function openTeams(page: Page) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Your team' }).click();
  await page.getByRole('heading', { name: 'Your team' }).waitFor();
}

/** Makes the page think it was opened from an iPhone's Home Screen. */
async function inHomeScreenApp(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
}

async function openSignUp(page: Page) {
  await page.route('**/api/updates', (route) => route.fulfill({ json: { open: true } }));
  await openWithTeam(page, { extra: { open: null, left: 0 } }, SOLVED_VIEW);
  await page.getByRole('button', { name: 'Want more?' }).click();
}

/** Spells the first hint of the sample game, on a phone with a share sheet. */
async function openFirstHint(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve() });
  });
  await page.route(/\/api\/opening/, (route) =>
    route.fulfill({
      json: {
        puzzle: 'own:1',
        view: viewFor(
          route.request().url().includes('hint=') && played.ok ? played.state : opened,
          1,
        ),
      },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a game with a friend' }).click();
  await page.getByRole('heading', { name: 'Start with a hint' }).waitFor();
  await page.keyboard.type(HINT);
}

/** Gives hints for DOLPHIN in Down to one. */
async function countDown(page: Page, hints: string[]) {
  await page.goto('/down-to-one');
  await page.getByRole('heading', { level: 1 }).waitFor();
  for (const hint of hints) {
    await page.keyboard.type(hint);
    await page.keyboard.press('Enter');
    // The counts fall to their new values.
    await page.waitForTimeout(1500);
  }
}

/** Answers as the server does once the day's allowance is used up. */
const sayFull = (page: Page) =>
  page.route('**/api/**', (route) =>
    route.fulfill({ status: 503, json: { error: '2 Down is full', full: 'today' } }),
  );

const BOT_TURNS: GameState['turns'] = [
  { kind: 'hint', seat: 1, word: 'hare', colors: colorWord('hare', 'harvest') },
  { kind: 'hint', seat: 2, word: 'hold', colors: colorWord('hold', 'dolphin') },
];

async function openBotGame(page: Page, turns: GameState['turns']) {
  await startBot(page, turns);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bot' }).check();
  await page.getByRole('button', { name: 'Play with Bot' }).click();
  await page.getByRole('heading', { level: 1, name: /turn$/ }).waitFor();
}

async function openSolo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it on your own' }).click();
  await page.getByRole('heading', { name: 'Two hints are in' }).waitFor();
}

/** From an invite that's out, a solo round to its last screen. */
async function finishSolo(page: Page) {
  await page.getByRole('button', { name: 'Try a round on your own' }).click();
  await page.getByRole('heading', { name: 'Two hints are in' }).waitFor();
  await page.keyboard.type('pancake');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Got it. Now you give the hint' }).waitFor();
  await page.keyboard.type('coast');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'That’s the game' }).waitFor();
}

async function play(page: Page, player: string, word: string) {
  await startTurn(page, player);
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

async function guess(page: Page, player: string, word: string) {
  await startTurn(page, player);
  await page.getByRole('button', { name: /^Guess your word/ }).focus();
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

/** A phone that has cleared a few words in Down to one. */
async function soloScores(page: Page) {
  const words = [
    { id: '1', word: 'dolphin', bests: [['thread', 'phone'], ['another']] },
    { id: '2', word: 'harvest', bests: [['have']] },
    { id: '3', word: 'mystery', bests: [['storm', 'myths']] },
    { id: '97', word: 'politics', bests: [['split']] },
  ];
  await page.addInitScript(
    (scores) => {
      localStorage.setItem('2down:down-to-one', scores);
    },
    JSON.stringify({ version: 1, words, next: { id: '99', word: 'morning' } }),
  );
}

async function playThreeHints(page: Page) {
  await startSample(page);
  await play(page, 'Sam', 'hare');
  await play(page, 'Maya', 'hold');
  await play(page, 'Sam', 'stove');
}

const PARTY_WORDS = { isWord: () => true };

function moved(result: PartyResult): PartyGame {
  if (!result.ok) throw new Error(result.error);
  return result.game;
}

/** A hint party of four people and a robot, before it starts. */
const PARTY = ['Sam', 'Maya', 'Jo', 'Kit', null].reduce<PartyGame>(
  (game, name) => moved(addPlayer(game, name)),
  newParty(),
);

/** Its first round, with Sam guessing DOLPHIN and these hints in, from Maya, Jo, Kit and Bolt. */
function partyHints(...hints: string[]): PartyGame {
  const here = new Set(PARTY.players.map((p) => p.id));
  const [secret] = SAMPLE.words;
  if (!secret) throw new Error('No sample word');
  return hints.reduce(
    (game, word, i) => moved(sendHint(game, i + 2, word, PARTY_WORDS)),
    moved(startGame(PARTY, here, secret)),
  );
}

/** Two hints cancelled, and Sam has missed at the first of the other two. */
const partyMissed = () =>
  moved(guessWord(partyHints('hold', 'polish', 'hold', 'send'), 1, 'despite', PARTY_WORDS));

/** Opens a hint party as player `you` sees it. */
async function openParty(page: Page, game: PartyGame, you: number) {
  const here = new Set(game.players.map((p) => p.id));
  const reply: PartyReply = { type: 'view', view: partyView(game, you, here) };
  await page.route('**/api/lab/party/*', (route) =>
    route.fulfill({ json: { names: [], joined: true } }),
  );
  await page.routeWebSocket(/\/api\/lab\/party/, (ws) => {
    ws.send(JSON.stringify(reply));
  });
  await page.goto('/lab/party/HRTD');
  await page.locator('h1').waitFor();
}

for (const [name, open] of Object.entries(screens)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${name} ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      if (process.env.BLOCKS) {
        await page.addInitScript((blocks) => {
          localStorage.setItem('2down:blocks', blocks);
        }, process.env.BLOCKS);
      }
      await open(page);
      await settle(page);
      await page.screenshot({
        path: `${import.meta.dirname}/out/${name}-${colorScheme}.png`,
        scale: process.env.SHARP ? 'device' : 'css',
      });
    });
  }
}
