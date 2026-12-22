# 2 Down

A daily co-op word puzzle for two. Each of you is solving a secret word, and your partner holds its letters. You take turns spelling hint words from your tiles, and each hint shows as a Wordle-style row colored against your partner's word. Solve both words together in as few turns as you can.

## Layout

```
apps/web/          Preact app: screens, hint rows, hand, share card
apps/server/       Cloudflare Worker + Team and GameRoom Durable Objects
packages/game/     Rules engine shared by both, pure TypeScript
packages/pair/     Playing as a pair, for any game: seats, join links, codes, notifications
packages/ui/       The look any game can share: tiles, block buttons, colors and type
tools/wordbank/    Word bank, decoy and schedule scripts (see its README)
data/              Outputs of those scripts, with the real puzzles encrypted
```

There are two ways to play:

- **Two phones.** One of you starts a team and sends the other a join link. From then on each phone opens straight into your team's game for the day. The server is the referee: a `GameRoom` Durable Object per team per day holds the game, checks every move with the same rules code the app uses, and sends each phone only its own view over a WebSocket, so no phone ever receives its own secret word. You can spell the first hint before there's a team at all: it goes out with the join link, and your friend's first screen is that hint. There are no accounts; a phone's seat is a random token in an httpOnly cookie, and the server stores only its hash.
- **One phone.** Two players pass a single phone, with a hand-off screen between turns so neither sees the other's tiles. The Worker hands out the day's puzzle (`/api/puzzle/:date`, today only) and checks words (`/api/words?w=...`).

**On a first visit**, usually from a shared result, the start screen says what the game is and offers two things: a game with a friend, or a short solo round. The round (`apps/web/src/lib/solo.ts`) has fixed words that no daily or practice puzzle can use. Once a phone has been on a team or started a one-phone game, it opens on today's puzzle instead.

Either way the schedule and the dictionary never ship in the static site.

### Playing through the day

You don't have to be on at the same time. While you wait, you can try out your next hint or guess; nothing is sent until you play it. If your partner isn't looking, a button texts them a link to the game, and the bell turns on notifications for when they've played. A game left unfinished at midnight can still be finished the next day, above the new puzzle.

Notifications are standard web push (`packages/pair/src/server/push.ts`), with no library or outside service. A `Push` Durable Object makes the site's signing key the first time it's needed, so there's no secret to set up. A notice says what happened and whose turn it is, never a letter from the game, and only goes to a phone that doesn't have the game on screen. iPhones and iPads allow web push only for apps on the Home Screen, so there the bell explains how to add it.

### Extra games

A pair who want more than the daily can play 5 extra games, on 6-letter words the daily never uses. Either of you starts one from the start screen or the results, and it waits in the same place for the other. They have no deadline, and stay out of stats, streaks and the share card.

Every pair gets the same daily, but not the same extra games: the server keeps track of which ones each player has been given, with any partner, and picks one that's new to both.

### Email sign-up

A pair who've played all 5 extra games can leave an email address, to hear when there's more to play. The list lives in [Kit](https://kit.com), which emails each person a link to confirm from and puts an unsubscribe link in everything it sends. The Worker (`apps/server/src/updates.ts`) passes the address on and keeps nothing.

The button only shows on a site that has both of these repository secrets, which the deploy job hands to the live Worker and never to a PR preview:

- `KIT_API_KEY`: a v4 API key from Kit's developer settings.
- `KIT_FORM_ID`: the number in the form's address in Kit. In that form's settings, turn on the confirmation email and leave "Auto-confirm new subscribers" off, or people will be added without confirming.

To close sign-ups, delete them from the repository and from the Worker's secrets in Cloudflare.

### Leaving and deleting

Leaving a team deletes that player's name, seat and notifications, in the team and in every game room. The partner keeps the games and can invite someone back. Once both have left, or nobody has opened the team for 400 days, its alarm deletes the rooms and then the team. The metrics rows stay, since they hold no names. `/privacy` says all this to players.

### Practice games (hidden)

For extra games beyond the daily, without it showing to everyone else. Nothing in the app mentions practice until a phone opens a practice link.

```sh
export PRACTICE_ADMIN_TOKEN=...        # the token the site was deployed with
pnpm practice:key new --phones 15 --hours 24 --label "family chat"   # prints the link
pnpm practice:key list
pnpm practice:key revoke <id>        # stop a link; add --lock-phones to lock the phones it unlocked too
pnpm practice:key lock-all           # stop every link and lock every phone, e.g. at launch
```

- **A link** has an expiry and a cap on phones. Opening it unlocks that phone for good; once the key expires, is revoked or is full, a forwarded link does nothing. Phones it already unlocked stay unlocked, unless you lock them (`revoke --lock-phones`, or `lock-all`). A locked phone loses the menu item and can't start games; a game already going can still be finished. The token is only applied when the site deploys: after setting or changing the secret, the next deploy picks it up, and from then on keys can be made any time.
- **An unlocked phone** gets "Practice game" in the ⋯ menu. It starts a game and sends the usual one-use join link, so the partner doesn't need to be unlocked (but can't start games of their own), and a forwarded invite can't let a third person in.
- **Puzzles** come from a pool the scheduler never draws from, so practice can't spoil a daily.
- **Practice games** stay out of stats, streaks and the share card.

The token is the `PRACTICE_ADMIN_TOKEN` repository secret, which the deploy job hands to the Worker. Without it the key routes don't exist.

### Metrics

A private page shows how many pairs play, how many come back the next day and a week later, and how many games get finished and solved, and how many people have tried an extra game. Get its link, then open it on your phone, which remembers it:

```sh
PRACTICE_ADMIN_TOKEN=... pnpm metrics:link
```

One `Metrics` Durable Object keeps one row per pair per day: a team id, the date, the turns and the result, never a name or a word. It also keeps one row per extra game: which of the two players has taken a turn in it, and whether it's finished. The daily numbers count two-phone daily games only. The link comes from the same token as practice keys, so changing the token changes the link.

One Worker serves the built web app as static files and handles `/api/*` itself, so the app and API share an origin.

## Working on it

Needs Node 22 and pnpm (`corepack enable` picks the pinned version).

```sh
pnpm install
pnpm dev                       # web app on http://localhost:5173
pnpm --filter @two-down/server dev   # API and game rooms on http://localhost:8787 (proxied from /api)
pnpm check                     # lint, format, types, unit tests
pnpm e2e                       # Playwright + axe on iPhone and Android, against the real Worker
pnpm shots                     # screenshots of the sample game, into apps/web/shots/out/
```

## Principles

- **Small.** Preact is the only runtime dependency. Styling is hand-written CSS on the tokens in `packages/ui/src/tokens.css`.
- **Accessible.** WCAG 2.2 AA is a release gate. Every state is shown by shape as well as color, axe runs in every end-to-end test, and tests assert on the accessibility tree.
- **Deterministic content.** No AI in the words, decoys or puzzles: the same input always builds the same puzzle.
