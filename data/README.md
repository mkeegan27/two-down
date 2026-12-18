# Data

Outputs of [`tools/wordbank`](../tools/wordbank/), committed so every puzzle can be reviewed before anyone plays it. Everything here is generated except `review.json`, which holds the hand decisions.

| File              | What it is                                                                                 | Made by                        |
| ----------------- | ------------------------------------------------------------------------------------------ | ------------------------------ |
| `dictionary.txt`  | The play dictionary: every legal hint word. ENABLE (public domain) minus a slur blocklist. | `pnpm wordbank:dictionary`     |
| `familiarity.tsv` | A frozen wordfreq 3.1.1 snapshot: how familiar each word is (Zipf scale).                  | `tools/wordbank/freq.py`       |
| `review.json`     | Hand review: words approved for launch, and words vetoed as secrets.                       | `pnpm bank:review`, or by hand |
| `bank.json`       | Secret-word candidates with their decoys, green counts and any built-in giveaways.         | `pnpm bank:build`              |
| `schedule.json`   | A year of daily puzzles: two secret words and their decoys per date.                       | `pnpm puzzles:schedule`        |

`schedule.json` holds every answer, so it's bundled into the Worker, never the static site.

Familiarity scores come from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, CC BY-SA 4.0.
