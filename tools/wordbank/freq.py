"""Snapshots word familiarity into data/familiarity.tsv.

The one Python step, because wordfreq lives in Python. It runs rarely: the
snapshot is committed, and everything else reads the snapshot, so the bank
never shifts when wordfreq updates. Run from the repo root:

    python3 -m venv .venv && .venv/bin/pip install -r tools/wordbank/requirements.txt
    .venv/bin/python tools/wordbank/freq.py

wordfreq data is CC BY-SA 4.0 (Robyn Speer); the app credits it on its About screen.
"""

from importlib.metadata import version
from pathlib import Path

from wordfreq import zipf_frequency

DATA = Path(__file__).resolve().parents[2] / "data"
FLOOR = 3.0  # below this, a word is too rare to be a secret or a likely hint

words = (DATA / "dictionary.txt").read_text().split()
rows = []
for word in words:
    zipf = zipf_frequency(word, "en")
    if zipf >= FLOOR:
        rows.append(f"{word}\t{zipf:.2f}")

header = f"# wordfreq {version('wordfreq')}, English Zipf >= {FLOOR}. CC BY-SA 4.0.\n"
(DATA / "familiarity.tsv").write_text(header + "\n".join(rows) + "\n")
print(f"familiarity.tsv: {len(rows)} words")
