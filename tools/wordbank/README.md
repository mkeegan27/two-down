# Word bank

Deterministic scripts that build the game's content into [`data/`](../../data/). No AI picks words, decoys or puzzles: the same inputs always build the same files, and a test fails the build if the committed files drift from what the scripts produce.

## The pipeline

```sh
pnpm wordbank:dictionary   # 1. ENABLE, checked against a pinned SHA-256, minus blocklist.txt
.venv/bin/python tools/wordbank/freq.py   # 2. familiarity snapshot (the one Python step, rarely rerun)
pnpm bank:build            # 3. secret-word candidates + decoys (about 40 s)
pnpm puzzles:schedule      # 4. a year of puzzles
pnpm puzzles:practice      # 5. top up the practice pool (never changes existing puzzles)
pnpm puzzles:preview 2027-03   # read a month of puzzles, spoilers and all
pnpm bank:review           # approve or veto words, one keypress each
```

Step 2 needs `pip install -r tools/wordbank/requirements.txt` in a virtualenv.

## Secret words

Familiar (wordfreq Zipf 3.5+) 7- and 8-letter ENABLE words that aren't simple inflections (-s, -es, -ies, -ed, -ied, -ing, -ly, -ily, -iest), minus anything vetoed in `data/review.json`.

Some words spell a near-copy of themselves from their own letters, like CHICKEN spelling CHICK: five greens in one turn. Decoys can't prevent that, so the bank lists those giveaways and the scheduler skips the word.

## Decoys

See the header of [`src/decoys.ts`](src/decoys.ts). In short: score every set of four letters by the greens the hand can reach (late slots weigh most) and the hints it can spell, reject sets that open a giveaway (HARVEST + D spells HARDEST) or leave under 3 vowels, then pick among the top 5 by a hash of the word. It matches the Python prototype exactly (DOLPHIN, HARVEST in the tests).

## The schedule and the testing phase

Two dates in [`packages/game/src/calendar.ts`](../../packages/game/src/calendar.ts) drive numbering:

- `TEST_START`: test puzzle 1. Until launch, every day is "Test puzzle N" and the schedule can be rebuilt freely.
- `LAUNCH_DATE`: puzzle No. 1. Unset until launch.

To launch: approve the words with `pnpm bank:review`, set `LAUNCH_DATE`, run `pnpm bank:build && pnpm puzzles:schedule`, and commit. The schedule then starts on launch day, only uses approved words, and from then on every rebuild keeps all puzzles up to tomorrow exactly as they were.

The scheduler pairs two words of similar difficulty (familiarity plus how hard the hand makes late slots to clue), never with the same first three letters, and follows a weekly curve: Monday easiest, Saturday hardest, Sunday an 8-letter day.

## Practice puzzles

`data/practice.json` holds puzzles for hidden practice games (see the root README). They're built from bank words the schedule doesn't use, paired like a daily, three 7-letter puzzles then an 8-letter one. The pool is append-only, and the scheduler never takes a practice word: a pick that lands on one moves to the next word in line without another draw, so setting aside words the schedule never chose leaves the schedule as it was.
