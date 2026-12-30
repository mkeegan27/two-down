# 2 Down

A daily word puzzle for two. You each have a secret word, and your partner holds its letters. Solve both together in as few turns as you can.

**[Play it at 2down.mikekeegan.com](https://2down.mikekeegan.com)**. No account or download. On your own? The first screen has a short solo round.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/game-dark.png">
  <img src="docs/images/game-light.png" alt="Three phone screens from a sample game: spelling the hint POLISH for a partner whose word is DOLPHIN, guessing HARVEST from the partner's hints, and the results screen with both words solved in 5 turns.">
</picture>

## How it plays

- **You can see your partner's word, but not your own.** Your tiles are the letters of their word plus four decoys.
- **Give a hint, or guess.** On your turn, spell any real word from your tiles, and its letters are colored against your partner's word, Wordle-style. Or use the hints you've been given to guess your own word.
- **You solve it as a pair.** Every hint and guess counts as a turn, so the best hints say the most in one word. Once one of you has solved, the other can pass for free and wait for a better hint.

Play it live on two phones, take turns through the day, or pass one phone back and forth. Everyone gets the same puzzle each day, and you can play with more than one person: if one of you has already had it, the two of you get other words.

## What's interesting in the code

**A phone never receives its own secret word.** On two phones the server is the referee. It checks each move with the same rules code the app uses, then sends each player only what they're allowed to see, so your own word isn't in anything your phone receives until you've solved it. An end-to-end test plays a full game and checks every message each phone received. See [`referee.ts`](apps/server/src/referee.ts) and [`view.ts`](packages/game/src/view.ts).

**Decoys are chosen by a scoring algorithm.** Four extra letters decide whether a hand is fun or hopeless. For every secret word, a script tries every set of four, rejects any that let a common word give it away (HARVEST plus a D spells HARDEST), and scores the rest by the useful hints they can spell. The same word always gets the same decoys. See [`decoys.ts`](tools/wordbank/src/decoys.ts).

**The answers are in this repo, encrypted.** The puzzles and the private seed that ordered them are locked with AES-256-GCM, and only the live site's deploy can open them. Tests and previews play sample puzzles that can never be real ones. See [`vault.ts`](tools/wordbank/src/vault.ts).

**Pairing needs no accounts.** One player sends a one-time link. After that, a phone's seat is a random token in an httpOnly cookie, and the server stores only its hash. See [`seats.ts`](packages/pair/src/server/seats.ts).

**"Your turn" notifications use no library or outside service.** The Worker does web push's encryption and signing itself with Web Crypto, and is tested against the worked example in the standard. See [`push.ts`](packages/pair/src/server/push.ts).

**The tiles move like blocks.** They fly from the keyboard into the row, land slightly crooked and straighten when played. Then they travel: a word you play moves to its place on the board or the next screen. It's all the browser's own animations, and all of it is off under Reduce Motion. See [`motion.ts`](apps/web/src/lib/motion.ts) and [`transition.ts`](apps/web/src/lib/transition.ts).

## Decisions and trade-offs

- **A wrong guess gets no colors.** Wordle-style feedback on your own word would let you solve it alone. Without it, you need your partner's next hint.
- **A pass is free.** It used to cost a turn, so it was never better than a wild guess. In simulated 7-letter games, making it free took typical pairs from 12.1 turns to 10.3 ([#52](https://github.com/mkeegan27/two-down/pull/52)).
- **Tiles differ in brightness, not only color.** The first version marked them with a corner dot and ring, which were too small to tell apart on a phone. Lighter orange with dark letters replaced them ([#20](https://github.com/mkeegan27/two-down/pull/20)).
- **Sharing one phone trades secrecy for simplicity.** That phone has to hold both words, so the app fetches them from an open API, and anyone determined to look up the day's words can. It only answers for dates that are today somewhere in the world. Two-phone games don't use it.

## How it fits together

```mermaid
flowchart LR
  A["Phone A<br>Preact app"] <-->|"WebSocket:<br>A's view only"| R
  B["Phone B<br>Preact app"] <-->|"WebSocket:<br>B's view only"| R
  subgraph Cloudflare
    W["Worker<br>static app, API, limits"]
    R["GameRoom<br>one per team per day"]
    T["Team<br>seats, stats, invites"]
    R -->|"result"| T
    W --> T
  end
  A -->|"HTTPS"| W
  B -->|"HTTPS"| W
```

One Cloudflare Worker serves both the app and the API. Each game is its own Durable Object, a small server with its own storage, so a pair's moves are handled in order in one place. The Worker checks a phone's seat before connecting it to its game.

```
apps/web/          Preact app: screens, tiles, keyboard, motion
apps/server/       Cloudflare Worker and Durable Objects
packages/game/     Rules engine shared by both, pure TypeScript
packages/pair/     Playing as a pair, for any game: seats, join links, codes, notifications
packages/lab/      Rules of the games being tried out at /lab
packages/ui/       The look any game can share: tiles, block buttons, colors and type
tools/wordbank/    Word bank, decoy and schedule scripts
tools/admin/       Command-line tools for running the live site
data/              What the word bank scripts build
docs/              How each part behaves, and how the live site is run
```

## Principles

- **Accessible.** The target is WCAG 2.2 AA. Tile colors also differ in brightness, so they read without telling teal from orange. Moves are announced to screen readers, and axe checks the main screens in the end-to-end tests.
- **Small.** Preact and its signals package are the only runtime dependencies. The app's HTML, CSS and JavaScript come to about 50 kB gzipped, with hand-written CSS on [design tokens](packages/ui/src/tokens.css).
- **Private.** No ads, nothing that follows you to other sites, and fonts come from the phone. Leaving a team deletes your name and seat.
- **Predictable content.** No AI picks the words, decoys or puzzles. The same input always builds the same puzzle, and a test fails if the committed files drift from the scripts.
- **Tested before it ships.** About 300 unit tests, and more than 100 end-to-end tests that run against the real Worker on iPhone (WebKit) and Android (Chromium) screens. Every pull request gets its own preview site, and only a build that passes everything goes live.

## How it was built

I use AI tools to help with the code. The design and decisions are mine.

## Run it

Needs Node 22 or later and pnpm (`corepack enable` picks the pinned version). No keys or accounts: local games use the sample puzzles.

```sh
pnpm install
pnpm --filter @two-down/web build      # once: the server needs a built app to start
pnpm --filter @two-down/server dev     # API and game rooms on http://localhost:8787
pnpm dev                               # in a second terminal: the app on http://localhost:5173
```

| Command      | What it does                                                |
| ------------ | ----------------------------------------------------------- |
| `pnpm check` | Lint, formatting, types and unit tests                      |
| `pnpm e2e`   | Playwright and axe, against the real Worker running locally |
| `pnpm shots` | Screenshots of the sample game, into `apps/web/shots/out/`  |

## Read more

- [How it works](docs/how-it-works.md): pairing, playing through the day, extra games, and what gets deleted
- [The word bank](tools/wordbank/README.md): how words, decoys and the schedule are built
- [The data files](data/README.md): what each one is and where it came from
- [Running the live game](docs/operations.md): secrets, practice links and the metrics page

## License

Copyright © 2026 Mike Keegan. All rights reserved. The code is here to read, not to reuse.

The word familiarity scores in `data/familiarity.tsv` come from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, under CC BY-SA 4.0. The dictionary is based on ENABLE, which is in the public domain.
