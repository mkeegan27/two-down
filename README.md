# 2 Down

A daily co-op word puzzle for two. Each of you is solving a secret word, and your partner holds its letters. You take turns spelling hint words from your tiles, and each hint shows as a Wordle-style row colored against your partner's word. Solve both words together in as few turns as you can.

## Layout

```
apps/web/          Preact app: screens, hint rows, hand, share card
apps/server/       Cloudflare Worker: serves the app and the game API
packages/game/     Rules engine shared by both, pure TypeScript
tools/wordbank/    Word bank, decoy and schedule scripts (see its README)
data/              Committed outputs of those scripts
```

For now the app is the one-phone game: two players pass a single phone, with a hand-off screen between turns so neither sees the other's tiles. The Worker hands out the day's puzzle (`/api/puzzle/:date`, today only) and checks words (`/api/words?w=...`), so the schedule and dictionary never ship in the static site. Two phones come next.

One Worker serves the built web app as static files and handles `/api/*` itself, so the app and API share an origin.

## Working on it

Needs Node 22 and pnpm (`corepack enable` picks the pinned version).

```sh
pnpm install
pnpm dev                       # web app on http://localhost:5173
pnpm --filter @two-down/server dev   # API on http://localhost:8787 (proxied from /api)
pnpm check                     # lint, format, types, unit tests
pnpm e2e                       # Playwright + axe on iPhone and Android, against the real Worker
```

## Principles

- **Small.** Preact is the only runtime dependency. Styling is hand-written CSS on the tokens in `apps/web/src/styles/tokens.css`.
- **Accessible.** WCAG 2.2 AA is a release gate. Every state is shown by shape as well as color, axe runs in every end-to-end test, and tests assert on the accessibility tree.
- **Deterministic content.** No AI in the words, decoys or puzzles: the same input always builds the same puzzle.
