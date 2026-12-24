# Word bank

Deterministic scripts that build the game's content into [`data/`](../../data/). No AI picks words, decoys or puzzles: the same inputs always build the same puzzles, and a test fails the build if the bank or the samples drift from what the scripts produce.

## The pipeline

```sh
pnpm wordbank:dictionary   # 1. ENABLE, checked against a pinned SHA-256, minus blocklist.txt
.venv/bin/python tools/wordbank/freq.py   # 2. familiarity snapshot (the one Python step, rarely rerun)
pnpm bank:build            # 3. secret-word candidates + decoys (about 40 s)
pnpm puzzles:samples       # 4. the sample puzzles tests and previews play
pnpm puzzles:golf          # words for hint golf, an experiment in the lab
pnpm puzzles:build         # 5. the real puzzles (needs the key)
pnpm puzzles:preview 2027-03   # read a month of real puzzles, spoilers and all (needs the key)
pnpm bank:review           # approve or veto words, one keypress each
```

Step 2 needs `pip install -r tools/wordbank/requirements.txt` in a virtualenv.

## Secret words

Familiar (wordfreq Zipf 3.5+) 6-, 7- and 8-letter ENABLE words that aren't simple inflections (-s, -es, -ies, -ed, -ied, -ing, -ly, -ily, -iest), minus anything vetoed in `data/review.json`.

Some words spell a near-copy of themselves from their own letters, like CHICKEN spelling CHICK: five greens in one turn. Decoys can't prevent that, so the bank lists those giveaways and the scheduler skips the word.

## Decoys

See the header of [`src/decoys.ts`](src/decoys.ts). In short: score every set of four letters by the greens the hand can reach (late slots weigh most) and the hints it can spell, reject sets that open a giveaway (HARVEST + D spells HARDEST) or leave under 3 vowels, then pick among the top 5 by a hash of the word. It matches the Python prototype exactly (DOLPHIN, HARVEST in the tests).

## The real puzzles

This repo is public, so the puzzles in it are locked. `data/puzzles.enc.json` holds the daily schedule, the practice pool, the extra games and the private seed that ordered them, encrypted with AES-256-GCM. Everything that builds them is public; without the seed, it can't tell anyone what's next.

- **The key** is the `PUZZLE_KEY` repository secret. Only the live site's deploy reads it, to unlock the puzzles, check them and bundle them into the Worker. A wrong key or a bad puzzle stops the deploy, and the site stays as it was.
- **Everything else** (tests, PR previews, local servers) plays the samples in `data/puzzles.json`, built from words the scheduler refuses.
- **Past puzzles** stay in the list by date, unchanged. Every rebuild keeps them and the next 3 days, so merge a rebuild within 3 days.

`pnpm puzzles:new-key` makes the key, reshuffles every puzzle that isn't out yet and starts a new practice pool. Run it if the key leaks; it needs the old key to read the puzzles. It saves the key to `~/.config/two-down/puzzle-key` and to GitHub. Keep another copy: GitHub never shows a secret again, and without the key the past puzzles can't be read or rebuilt.

## The schedule and the testing phase

Two dates in [`packages/game/src/calendar.ts`](../../packages/game/src/calendar.ts) drive numbering:

- `TEST_START`: test puzzle 1. Until launch, every day is "Test puzzle N".
- `LAUNCH_DATE`: puzzle No. 1. The numbers restart by themselves at midnight that day, so the change can go live earlier.

Once `LAUNCH_DATE` is set, new puzzles only use words approved in `data/review.json`, and the test puzzles already played stay in the list. After a word review, or to move the date, run `pnpm bank:build && pnpm puzzles:samples && pnpm puzzles:build` and commit. Do it at least 4 days before launch day: a rebuild leaves the next 3 days as they are, approved or not.

The schedule aims for a year from launch. If the approved words run out sooner it ends early, after at least 120 days, and `pnpm puzzles:build` prints its last day. Approve more words and rebuild before then to carry it on.

The scheduler pairs two words of similar difficulty (familiarity plus how hard the hand makes late slots to clue), never with the same first three letters, and follows a weekly curve: Monday easiest, Saturday hardest, Sunday an 8-letter day.

## Extra games

The extra games are 6-letter puzzles, paired like the practice pool and append-only too. The daily has no 6-letter days, so they can't spoil it or use up its words. With only 6 letters, a hint that matches 4 of them already gives the word away, so that's the limit here instead of 5. The live site has none until `pnpm puzzles:build` has added them to the encrypted file; until then the app doesn't offer any.

## Practice puzzles

The practice pool holds puzzles for hidden practice games (see [running the live game](../../docs/operations.md#practice-games-hidden)). They're built from bank words the schedule doesn't use, paired like a daily, three 7-letter puzzles then an 8-letter one. The pool is append-only, except that a puzzle with a vetoed word is replaced in its place (extra games work the same way), and the scheduler never takes a practice word: a pick that lands on one moves to the next word in line without another draw, so setting aside words the schedule never chose leaves the schedule as it was.
