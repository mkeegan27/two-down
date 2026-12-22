# Working on 2 Down

What the game is and how it's laid out: `README.md`. This file is what saves you from finding things out twice.

## Never spoil the puzzle

Mike plays the daily blind. The real puzzles are encrypted in `data/puzzles.enc.json`: never decrypt them, ask for the key, or run `pnpm puzzles:preview`. Older commits hold unencrypted ones, so don't print `data/schedule.json` or `data/practice.json` from history. Never show words from `data/bank.json` in a message, PR, commit, screenshot or test name, and don't print it. For examples use the sample game, DOLPHIN / HARVEST (`apps/web/e2e/sample.ts`). `data/puzzles.json` is safe: it holds samples that can never be real answers, for tests, previews and local servers.

## Commands

- `pnpm install`, then `pnpm check` (lint, format, types, unit tests). `pnpm format` fixes formatting.
- `pnpm shots -g guess` takes light and dark screenshots of one screen: `first`, `solo`, `solohint`, `solodone`, `start`, `startteam`, `extra`, `extralead`, `extradone`, `signup`, `signupsent`, `menu`, `howto`, `stats`, `teams`, `practice`, `invite`, `code`, `setup`, `sendlink`, `handoff`, `hint`, `guess`, `missed`, `ownmiss`, `results`, `revealed`, `inapp`, `firsthint`, `sendhint`, `hintsent`, `hintinvite`, `firstturn`, `firstturnhint`, `firstturnwait`, `waiting`, `homescreen`, `yesterday`, `notfound`, `privacy`, `leaveteam`, `badlink` or `ownlink`. They land in `apps/web/shots/out/`. Add a screen in `apps/web/shots/shots.ts` instead of writing a one-off script. Look at one theme unless colors changed. Use `SHARP=1` for pictures meant for Mike.
- `pnpm e2e` runs on WebKit and Chromium in CI. Claude's cloud machine has no WebKit, so the `iphone` project can't run there; leave it to CI.
- For now CI skips `pnpm e2e` on pull requests to save Actions minutes; it still runs on `main` before the deploy. When a change touches screens or play, run the `android` project yourself before pushing.

## Where things are

- Rules, shared by the app and the server: `packages/game/src/game.ts`
- App state and moves: `apps/web/src/store.ts`. Turn screen: `screens/Turn.tsx`, `components/WordPanel.tsx`, `components/Keys.tsx`
- Tiles, block buttons, Back, colors and type, shared by every game: `packages/ui/`. It never imports a game, and changing it changes every game. Game layout and keys: `styles/game.css`. Motion: `lib/motion.ts`
- Rate limits: `apps/server/src/limits.ts`. Page addresses: `apps/web/public/_redirects` (anything not listed is a 404)
- Extra games (6 letters, `FREE_EXTRAS` per pair, never repeated across a player's partners): `apps/server/src/teams.ts`, `apps/web/src/components/ExtraGame.tsx`
- Email sign-up for updates: `apps/server/src/updates.ts`, `updates-live.ts`, `components/UpdatesSignUp.tsx`
- Pair play that any game could use (seats, join links, codes, sending notifications, and the live room and team storage in `src/objects/`): `packages/pair/`. It never imports a game
- 2 Down's two-phone play, on top of that: `apps/server/src/objects.ts`, `live.ts`. Notifications: `apps/server/src/notices.ts` (what they say), `apps/web/src/lib/push.ts`, `apps/web/public/sw.js`

`store.ts` and `game.css` are long. Search them and read the part you need.

## Rules that are easy to break

- Tile states must read without telling teal from orange: right spot is dark with a white letter, in the word is light with a dark letter, not in the word fades. Mike chose this over corner marks, so keep the brightness gap.
- Voice is plain and warm: what happened, then whose turn it is ("Sam left you a hint. Your turn."). Only the win gets excited. Notifications never include letters from the game.
- `/privacy` (`screens/Privacy.tsx`) must match what the code keeps and sends. Change both in the same pull request. No analytics, recording, ad pixels or fonts from other sites.
- All motion is off under Reduce Motion.
- Game keys act on touch, not on click (`onPress` in `Keys.tsx`): browsers drop clicks when two taps overlap.
- Buttons are blocks like the tiles, not pills. Corners come from `--radius-control` and `--radius-card`, and Back is `BackButton` in `packages/ui`.
- Past puzzles are never changed or dropped, so they can be played again later. Rebuilds keep them and the next 3 days.
- Preact is the only runtime dependency. Ask before adding another.
- No AI in words, decoys or puzzles; the scripts must give the same result every time.

## Keeping it cheap

- One pull request per thread. Start a new thread for the next piece of work.
- Run the tests your change touches while you work, and `pnpm check` once before pushing. Push once, when it's ready, because each push reruns CI.
