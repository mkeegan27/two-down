# Running the live game

The parts only the person running the site needs. Everything here is optional: the game deploys and plays without these secrets. Making and locking the real puzzles is in [the word bank's README](../tools/wordbank/README.md#the-real-puzzles).

## Email sign-up

A pair who've played all 5 extra games can leave an email address, to hear when there's more to play. The list lives in [Kit](https://kit.com), which emails each person a link to confirm from and puts an unsubscribe link in everything it sends. The Worker (`apps/server/src/updates.ts`) passes the address on and keeps nothing.

The button only shows on a site that has both of these repository secrets, which the deploy job hands to the live Worker and never to a PR preview:

- `KIT_API_KEY`: a v4 API key from Kit's developer settings.
- `KIT_FORM_ID`: the number in the form's address in Kit. In that form's settings, turn on the confirmation email and leave "Auto-confirm new subscribers" off, or people will be added without confirming.

To close sign-ups, delete them from the repository and from the Worker's secrets in Cloudflare.

## Practice games (hidden)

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

## Metrics

A private page shows how many pairs play, how many come back the next day and a week later, how many games get finished and solved, and how many people have tried an extra game. For Down to one it shows how many people play, how many come back, how many clear a word and how many words they clear a day. Get its link, then open it on your phone, which remembers it:

```sh
PRACTICE_ADMIN_TOKEN=... pnpm metrics:link
```

One `Metrics` Durable Object keeps one row per pair per day: a team id, the date, the turns and the result, never a name or a word. It also keeps one row per extra game: which of the two players has taken a turn in it, and whether it's finished. Down to one has one row per player per day: whether they gave a hint, and how many words they cleared for the first time. Replays aren't counted, and neither is What fits?. Games with the bot have a row per player per day too: how many they started, finished and solved, and the turns the solved ones took. The phone says so itself, since those games are played on it (`apps/server/src/bot-games.ts`). The daily numbers count two-phone daily games only.

The page opens with a funnel: how many people open the site for the first time, start a game, have a partner join, take more than one turn, finish, and come back the next day and a week later. People whose first visit was an invite are counted apart, since they skip the first steps. The app tells the server once a day that it was opened (`POST /api/visit`). A first visit only adds one to a count for the day, and leaves a cookie saying which day and which way. Starting or joining a game turns that into a row under the player's random number, which later steps fill in. Link previews and search engines are left out: most never run the app, and the rest are told by name (`isBot` in `apps/server/src/visits-live.ts`). A visit costs one Worker request, and one Durable Object request if it's someone new or a player.

The link comes from the same token as practice keys, so changing the token changes the link.
