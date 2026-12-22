# Working on 2 Down

What the game is and how it's laid out: `README.md`. This file is what saves you from finding things out twice.

## Never spoil the puzzle

Mike plays the daily blind. Never show words from `data/schedule.json`, `data/practice.json` or `data/bank.json` in a message, PR, commit, screenshot or test name, and don't print those files. For examples use the sample game, DOLPHIN / HARVEST (`apps/web/e2e/sample.ts`).

## Commands

- `pnpm install`, then `pnpm check` (lint, format, types, unit tests). `pnpm format` fixes formatting.
- `pnpm shots -g guess` takes light and dark screenshots of one screen: `first`, `solo`, `solohint`, `solodone`, `start`, `handoff`, `hint`, `guess`, `missed`, `ownmiss`, `results`, `inapp`, `notfound` or `badlink`. They land in `apps/web/shots/out/`. Add a screen in `apps/web/shots/shots.ts` instead of writing a one-off script. Look at one theme unless colors changed. Use `SHARP=1` for pictures meant for Mike.
- `pnpm e2e` runs on WebKit and Chromium in CI. Claude's cloud machine has no WebKit, so the `iphone` project can't run there; leave it to CI.

## Where things are

- Rules, shared by the app and the server: `packages/game/src/game.ts`
- App state and moves: `apps/web/src/store.ts`. Turn screen: `screens/Turn.tsx`, `components/WordPanel.tsx`, `components/Keys.tsx`
- Tile colors and marks: `styles/tokens.css`, `styles/global.css`. Game layout and keys: `styles/game.css`. Motion: `lib/motion.ts`
- Rate limits: `apps/server/src/limits.ts`. Page addresses: `apps/web/public/_redirects` (anything not listed is a 404)
- Two-phone play: `apps/server/src/objects.ts`, `live.ts`

`store.ts` and `game.css` are long. Search them and read the part you need.

## Rules that are easy to break

- Tile states must read without telling teal from orange: right spot is dark with a white letter, in the word is light with a dark letter, not in the word fades. Mike chose this over corner marks, so keep the brightness gap.
- All motion is off under Reduce Motion.
- Preact is the only runtime dependency. Ask before adding another.
- No AI in words, decoys or puzzles; the scripts must give the same result every time.

## Keeping it cheap

- One pull request per thread. Start a new thread for the next piece of work.
- Run the tests your change touches while you work, and `pnpm check` once before pushing. Push once, when it's ready, because each push reruns CI.
