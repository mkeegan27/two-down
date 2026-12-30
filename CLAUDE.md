# 2 Down: contributor guide

Conventions for working in this repo, for people and coding agents. Start with [`README.md`](README.md) for what the game is and how the repo is laid out. [`docs/how-it-works.md`](docs/how-it-works.md) covers how each part behaves, and [`docs/operations.md`](docs/operations.md) covers secrets, practice links and metrics.

## Puzzle secrecy

The people who build the game also play it, so upcoming answers stay secret from everyone.

- Never decrypt `data/puzzles.enc.json`, ask for its key, or run `pnpm puzzles:preview`.
- Never print `data/schedule.json` or `data/practice.json` from git history: early commits hold unencrypted puzzles.
- Never print `data/bank.json`, or use its words in a message, pull request, commit, screenshot or test name.
- For examples, use the sample game, DOLPHIN / HARVEST (`apps/web/e2e/sample.ts`). `data/puzzles.json` is also safe: its samples can never be real answers.

## Commands

| Command               | What it does                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm check`          | Lint, formatting, types and unit tests                                                                 |
| `pnpm format`         | Fixes formatting                                                                                       |
| `pnpm e2e`            | End-to-end tests on WebKit and Chromium. Where WebKit isn't installed, run only the `android` project  |
| `pnpm shots -g guess` | Screenshots of one screen, light and dark, into `apps/web/shots/out/`. `SHARP=1` gives full resolution |

CI runs `pnpm e2e` on every pull request, and on `main` before the deploy. When a change touches screens or play, run the `android` project yourself before pushing.

Every screen `pnpm shots` can take is listed in `apps/web/shots/shots.ts`. To picture something new, add a screen there instead of writing a one-off script.

## Where things are

- **Rules**, shared by the app and the server: `packages/game/src/game.ts`
- **App state and moves:** `apps/web/src/store.ts`
- **Turn screen:** `screens/Turn.tsx` (a new player's first two are guided: `FirstTurn.tsx`, `SecondTurn.tsx`), `components/WordPanel.tsx`, `components/Keys.tsx`
- **Keyboards for any game:** `components/Keyboards.tsx` (a hand of tiles, A to Z, or both), `lib/hardware-keys.ts` and `lib/knocking.ts`. The screen passes in what a press does, and they never import `store.ts`. `Keys.tsx` and `lib/typing.ts` are 2 Down's own, on top of them
- **The look every game shares** (tiles, block buttons, Back, colors and type): `packages/ui/`. It never imports a game, and changing it changes every game
- **Game layout and keys:** `styles/game.css`
- **Sideways, folded and unfolded phones:** `styles/sideways.css`. A sideways page has the words on the left and the keys on the right. Check a new screen with `SIZE=594x340 pnpm shots` and `SIZE=951x543 pnpm shots`, an iPhone Duo held sideways, folded and unfolded. A camera can cover one side: `SIZE=466x678 COVERED=0x84x34x0 pnpm shots` is its Home Screen app, folded and upright. Styles use `--safe-right` and the rest (`packages/ui/src/tokens.css`), never `env()`. `body` keeps every page clear of the sides, so only what's fixed or in a dialog needs its own
- **Carved wood**, the other look for the blocks, picked in the menu: `packages/ui/src/wood.css`, `styles/wood.css`. Check a new screen in it with `BLOCKS=wood pnpm shots`
- **How to play:** `components/HowToPlay.tsx` replays the sample game in `lib/replay.ts`
- **The table** (your partner's rack across the top, yours at the bottom), on invites and expired links: `components/Table.tsx`, `components/Rack.tsx`
- **Motion:** on a screen, `apps/web/src/lib/motion.ts`. It works on any row or grid, and finds tiles by `data-` marks listed at the top of the file, never by a game's class names. Between screens, `transition.ts`: they dissolve on their own, and a tile marked `data-leaves` travels to the one marked `data-arrives` with the same name. Switching light and dark is `recolor`, there too
- **Swiping back, and Android's back button:** `apps/web/src/lib/history.ts`. It presses the `BackButton` on the screen. A new screen needs its number of steps in `stepsBack` in `store.ts`, unless it's one step from the start
- **Sound:** `apps/web/src/lib/sound.ts` (off until turned on in the menu). The tune at a win, and each letter's note, is `tune.ts`
- **Loading:** `Blank` in `packages/ui` covers what's on its way, at its real size. `components/Waiting.tsx` has the page for when that isn't known, and the words. `components/GoButton.tsx` is any button that waits on the server
- **Pair play that any game could use** (seats, join links, codes, sending notifications, and the live room and team storage in `src/objects/`): `packages/pair/`. It never imports a game
- **2 Down's two-phone play**, on top of that: `apps/server/src/objects.ts`, `live.ts`
- **Notifications:** `apps/server/src/notices.ts` (what they say), `apps/web/src/lib/push.ts`, `apps/web/public/sw.js`. The steps an iPhone needs first are `components/HomeScreenSteps.tsx`, and where its browser keeps Share is `lib/share-button.ts`
- **Which words a game gets** (one list per player, so nobody meets the same words twice): `apps/server/src/words.ts`, `player.ts`. Every joining order has a test in `partners.test.ts`; run it after any change to invites, teams or puzzle picking
- **Extra games** (6 letters, `FREE_EXTRAS` per pair, never repeated across a player's partners): `apps/server/src/teams.ts`, `apps/web/src/components/ExtraGame.tsx`
- **Down to one** (the game for one player, `/down-to-one`): `apps/web/src/lab/solo/`, `components/SoloRow.tsx`, `lib/lab.ts`, `packages/game/src/down-to-one.ts`, and its scores in `apps/server/src/down-to-one.ts`
- **Games with the bot:** how it plays is `packages/game/src/bot.ts`, and the room it plays in, on the phone, is `apps/web/src/lib/bot-room.ts`. Its words are `data/bot.json`
- **Lab** (experiments at `/lab`, which nothing links to): `apps/web/src/lab/`
- **Trying a new game for two:** give the slot its rules (`packages/lab/`) and a screen (`apps/web/src/lab/games.ts`). [How to add one](docs/how-it-works.md#games-for-two). The slot is `packages/pair/src/slot.ts`, `apps/server/src/lab.ts` and `apps/web/src/lab/slot/`, and never knows which game is in it
- **Games a pair has finished:** `finishedGames` in `apps/server/src/teams.ts`, `screens/Games.tsx`, `screens/PastGame.tsx`. Results share `components/GameResult.tsx`
- **Metrics:** `apps/server/src/metrics.ts`, `metrics-page.ts`. The funnel from first visit to coming back is `funnel.ts` and `visits-live.ts`, told by `apps/web/src/lib/visits.ts`
- **Email sign-up:** `apps/server/src/updates.ts`, `updates-live.ts`, `components/UpdatesSignUp.tsx`
- **Rate limits:** `apps/server/src/limits.ts`. Only `e2e/limits.spec.ts` plays with them on
- **Page addresses:** `apps/web/public/_redirects`. Anything not listed is a 404

`store.ts` and `game.css` are long. Search them and read the part you need.

## Design and accessibility

- Tile states must read without telling teal from orange. A letter in the right spot is dark with a white letter, one elsewhere in the word is light with a dark letter, and one not in the word fades. Keep that difference in brightness.
- Nothing on a page moves when what it's loading arrives. Something moves after 0.6 seconds, words come at 4, and a request gives up at 10.
- All motion is off under Reduce Motion.
- Game keys act on touch, not on click (`onPress` in `Keys.tsx`), because browsers drop clicks when two taps overlap.
- Buttons are blocks like the tiles, not pills. Corners come from `--radius-control` and `--radius-card`, and Back is `BackButton` in `packages/ui`.
- Every screen has a way out in the same place: `BackButton`, top left. The start screen has none, nor do short messages with one button that leaves, or an invite opened by someone new.
- The game of the day is "the daily" and any other is an "extra game", on every button and heading.
- Copy is plain and warm: what happened, then whose turn it is ("Sam left you a hint. Your turn."). Only the win gets excited.

## Privacy

- `/privacy` (`screens/Privacy.tsx`) must match what the code keeps and sends. Change both in the same pull request.
- No analytics, session recording, ad pixels or fonts from other sites.
- Notifications never include letters from the game.

## Content and dependencies

- No AI in words, decoys or puzzles. The scripts must give the same result every time.
- Past puzzles are never changed or dropped, so they can be played again later. Rebuilds keep them and the next 3 days.
- Preact and `@preact/signals` are the only runtime dependencies. Discuss before adding another.

## Pull requests

- Keep each pull request to one piece of work.
- Run the tests your change touches as you go, and `pnpm check` before pushing.
- Push once, when the change is ready, since every push runs CI.
- Write descriptions for any reader: what changed for players or developers, why, and how it was tested. State decisions as facts, without naming who asked for or approved them.
- Leave out private links (chats, project threads, internal docs) and notes to one reviewer.
