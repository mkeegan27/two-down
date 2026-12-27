# Data

Outputs of [`tools/wordbank`](../tools/wordbank/), committed so the site always builds from the same files. Everything here is generated except `review.json`, which holds the hand decisions.

| File               | What it is                                                                                  | Made by                        |
| ------------------ | ------------------------------------------------------------------------------------------- | ------------------------------ |
| `dictionary.txt`   | The play dictionary: every legal hint word. ENABLE (public domain) minus a slur blocklist.  | `pnpm wordbank:dictionary`     |
| `familiarity.tsv`  | A frozen wordfreq 3.1.1 snapshot: how familiar each word is (Zipf scale).                   | `tools/wordbank/freq.py`       |
| `review.json`      | Hand review: words approved for launch, and words vetoed as secrets.                        | `pnpm bank:review`, or by hand |
| `bank.json`        | Secret-word candidates with their decoys, green counts and any built-in giveaways.          | `pnpm bank:build`              |
| `puzzles.enc.json` | The real puzzles, encrypted: every daily puzzle, past and coming, practice and extra games. | `pnpm puzzles:build`           |
| `solo.json`        | Puzzles for the lab's solo games. Never real answers.                                       | `pnpm puzzles:solo`            |
| `bot.json`         | Games with the bot, and the words it knows. Never real answers.                             | `pnpm puzzles:bot`             |
| `puzzles.json`     | Sample puzzles for tests, PR previews and local servers. Never real answers.                | `pnpm puzzles:samples`         |
| `party.json`       | Words for the hint party prototype. None can ever be a real daily answer.                   | `pnpm party:words`             |

The live site's deploy unlocks the real puzzles and bundles them into the Worker, never the static site. See [the word bank's README](../tools/wordbank/README.md#the-real-puzzles).

Familiarity scores come from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, CC BY-SA 4.0.
