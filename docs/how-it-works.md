# How it works

What happens on each phone and on the server. Start with the [README](../README.md) for the overview.

One Worker serves the built web app as static files and handles `/api/*` itself, so the app and API share an origin.

## Two ways to play

- **Two phones.** One of you starts a team and sends the other a join link. From then on each phone opens straight into your team's game for the day. The server is the referee: a `GameRoom` Durable Object for each game holds it, checks every move with the same rules code the app uses, and sends each phone only its own view over a WebSocket, so no phone ever receives its own secret word. You can spell the first hint before there's a team at all: it goes out with the join link, and your friend's first screen is that hint. There are no accounts; a phone's seat is a random token in an httpOnly cookie, and the server stores only its hash.
- **One phone.** Two players pass a single phone, with a hand-off screen between turns so neither sees the other's tiles. The Worker hands out the day's puzzle (`/api/puzzle/:date`, today only), or other words if the phone's owner has had it already, and checks words (`/api/words?w=...`).

**On a first visit**, usually from a shared result, the start screen says what the game is and offers two things: a game with a friend, or a short solo round. The round (`apps/web/src/lib/solo.ts`) has fixed words that no daily or practice puzzle can use. Guess your word and give a hint with a letter of theirs, and the partner solves it. You watch them do it as you would on two phones: your hint lands on the board, their guess goes down in blank blocks, and it turns over into their word (`watchSoloGuess` in `store.ts`). Then the round ends with the same win as a real game. If a friend takes up an invite during the round, it carries on, and its last screen says who joined and opens the game with them (`watchForFriend` in `store.ts`). Once a phone has been on a team or started a one-phone game, it opens on today's puzzle instead.

**An invited friend's first turn**, on a phone that has never played, asks for one thing: a hint for their partner (`apps/web/src/screens/FirstTurn.tsx`). The hint they were given stays in view, but they can't guess yet, since one hint is rarely enough. Once they've played it, the screen with both words takes over while they wait.

**A new player's second turn** on two phones, for the friend and for whoever started the game, is taken a step at a time (`apps/web/src/screens/SecondTurn.tsx`). It's the first time they have a hint to go on and a choice to make. It shows their word and asks "Do you know your word?", with a button to give another hint and one to guess, and each opens a screen with just that to do. Back returns to the question, and letters already down stay. Someone who's already spelling when their turn comes isn't interrupted. After one such turn, every turn has both words up. The team notes who has got that far (`knowTurns` in `apps/server/src/teams.ts`), so nobody who has played is asked again on a new phone, or one whose browser has cleared its storage. Games with the bot skip this, and go straight to both words.

**How to play** replays a sample game in five steps: what you see, what your partner sees, a hint each way, then both words solved (`apps/web/src/components/HowToPlay.tsx`, with the game in `lib/replay.ts`). It opens from the start screen, the About page, the ⋯ menu during a game, and an invite on a phone that has never played, so a new friend can see what they're joining first.

**Sideways and folding phones.** On a page wider than it is tall, and short, the words go on the left and the keys on the right, so the keys never cover a hint. That's any phone held sideways, and an unfolded iPhone Duo. Upright, a very short page has slightly shorter keys, and an unfolded phone or a tablet has bigger blocks and keys. Turning, folding or unfolding mid-word keeps the letters, and brings the row being typed in back into view.

**Help during a game.** The ⋯ menu on the turn screen opens How to play, and the letters already spelled stay where they are. Until a player has chosen between a hint and a guess, a turn with both words up has a line saying what a turn is ("Give Sam a hint, or guess your word."). That's a first turn on one phone, or going first on two before there's any hint. The phone remembers the choice: once on two phones, and once for each seat on one phone.

When the invite has a hint in it, they play that turn before joining. `GET /api/join/:code/turn` sends their view of the game and checks the hint they spell, without storing anything. They give their name when they send it (`screens/SignHint.tsx`), which takes the seat and plays the hint in one step (`joinedWith` in `apps/server/src/objects.ts`). The sender's phone hears of both at once, so it goes from waiting straight to its turn. If the hint can't be played then, the friend's phone plays it once the game opens, or their turn opens with the letters still on the rack.

An invite with a hint in it is a `/hint/` link rather than a `/join/` one. Both open the same screen, but chats preview `/hint/` with a card that says a hint is waiting, the same for every invite (`hintPage` in `apps/web/vite.config.ts`).

Whoever sent an invite can open it to see what's in it. That doesn't use it up: the page shows their hint, and sends or copies the invite again (`OwnInvite` in `screens/Join.tsx`).

Either way the schedule and the dictionary never ship in the static site.

## Playing through the day

When you're both looking, you watch your partner's turn as it happens. Each letter they put down shows as a blank block where their word will go: a hint under your own word, a guess under theirs. Taking a letter back sends its block away. You see how many letters they have, never which, because a hint costs a turn and its letters shouldn't come free. Phones send only the count (`Spelling` in `protocol.ts`), and the room passes it on without keeping it.

Either of you can knock, to say "I'm here". It's an Easter egg, so nothing on screen mentions it. Tap your tiles or any empty space, and the tiles on both screens give a small jump, nearest the tap first (`jostle` in `lib/motion.ts`). Yours move a little less than theirs, and they move even when your partner is away. They move on every tap, as your finger lands, however fast you go. The keys never move. A phone sends one knock every 1.2 seconds at most, so it never nags, and the room passes it on only to a partner who's looking.

When they play, the blocks turn straight and pop off the letters (`comeAcross` in `lib/motion.ts`). A wrong guess is then shaken and struck through. Your partner's word is never taken as a guess, since the miss would show it to them: you're told whose word it is, and it's still your turn (`partners-word` in `game.ts`). A move that comes while your screen is off plays when you look, with its letters brought over the top of the screen. Nothing waits for any of this, so you can start typing right away.

The more letters of your word a hint places, the harder it lands (`slam` in `lib/motion.ts`). Up to two, it's set down tile by tile. Three come down as one word and shake the blocks around them. From four, the whole word hangs over its row and slams, and everything on the table jumps, a little higher with each letter. The hit throws the letters it placed up into your word. Only letters that are new to you count. A hint lands once: go back into a game you've already looked at, and it's just there, while the letters of your word travel over from the start screen. If you watched it being spelled, it's the blank blocks that rise and slam, so you don't know what's under them until they hit. With Reduce Motion on, the hint is just there.

You don't have to be on at the same time. While you wait, you can try out your next hint or guess; nothing is sent until you play it. If your partner isn't looking, a button texts them a link to the game, and the bell turns on notifications for when they've played. A game left unfinished at midnight can still be finished the next day, above the new puzzle.

The Back arrow over a game goes back to the start screen partway through a game (`leaveGame` in `store.ts`). It also leaves the room, so the partner sees that nobody is looking and their next move can send a notification. The game, and a hint or guess being tried out, are there on the way back in. On screens other than a game, the Back arrow stays at the top while the page scrolls.

Swiping from the edge of the screen on an iPhone, or using Android's back gesture or button, does what the Back arrow does (`lib/history.ts`). The browser's history holds one entry for each step back there is to take, and none on the start screen, where going back leaves the app. When the browser goes back one, the app presses the Back arrow that's on the screen, so there's one way out of each screen and not two. An open sheet closes first. On an invite opened from its link, going back returns to wherever the link was. Browsers skip history entries added without a tap, so a game opened from a notification gets its entry at the first tap.

Notifications are standard web push (`packages/pair/src/server/push.ts`), with no library or outside service. A `Push` Durable Object makes the site's signing key the first time it's needed, so there's no secret to set up. A notice says what happened and whose turn it is, never a letter from the game, and only goes to a phone that doesn't have the game on screen. iPhones and iPads allow web push only for apps on the Home Screen, so there the bell explains how to add it.

## The Home Screen app on an iPhone

An iPhone gives a site's Home Screen app its own cookies. It copies the browser's when the icon is added (from iOS 17.2) and never again, so a team joined later in Safari is missing from the app. "Your team" in the browser's ⋯ menu gives a six-letter code, and typing it under "Join with a code" in the app adds those teams, along with their games and stats (`bringTeams` in `apps/server/src/live.ts`).

The app gets a token of its own for each seat, so both places keep working (`alsoHeldBy` in `packages/pair/src/server/team.ts`). Moving the seat to a new phone, or leaving the team, signs out both. The code works once, for 10 minutes. The server keeps the hashes of the seats' tokens with it, never the tokens, and wrong tries count toward the same limit as join codes. Android's Home Screen app shares the browser's cookies, so none of this shows there.

## Passing

Once one of you has solved, either of you can pass (`canPass` in `packages/game/src/game.ts`). A pass hands the move over without using up a turn, so the player still solving can wait for another hint instead of guessing. On two phones and with the bot, a line above the keys says your partner passed and what to do next, since a pass leaves nothing on the board. Every place that counts turns uses `turnsTaken`, which leaves passes out. The game still keeps each pass as a move, because whose move it is and whether a phone's screen is out of date both depend on it.

## The win

When the last word goes in, the letters each player has been holding burst into the words they've solved, and the two words meet with a bump (`screens/Win.tsx`). Then the results come up. It plays by itself, takes about three seconds, and a tap skips it. On two phones, the letters you held leap off the top of your screen and your own word drops in from the top, so it reads the same wherever the two of you sit. Then your partner's word comes in to meet yours, and both phones end on both words. Each phone works the flights out from the words alone (`lib/burst.ts`), so nothing extra is sent. A partner who was away sees it the first time they open the game. With Reduce Motion on, the results come up right away.

With sound on, the win plays a tune. Every letter has its own wooden note, always the same one, so the two words write it, and both phones play the same one (`lib/tune.ts`). Both words play at once, over the letters' flight, and the last chord comes as the words bump. During play, a letter that a hint puts in its spot plays its note as it gets there. A note comes from its letter alone, so it gives nothing away that the tiles don't show. The sounds are made on the phone as they're needed, with nothing to download (`lib/sound.ts`). With Reduce Motion on, the tune plays over the results.

Sound is off until a player turns it on in the menu, and the choice stays on that phone.

The results end on tomorrow: who goes first, and when the puzzle opens. If that's your partner, a button turns on notifications for when they've played (`components/NextPuzzle.tsx`). A game finished after midnight points to today's puzzle instead. If your partner leaves the team while you're looking, their name stays on the game, and the end of the results offers a link to invite them back (`components/PartnerLeft.tsx`).

## Playing with several people

The day's puzzle is the same for everyone, so once you've played it with one person it's spoiled for the next. Seeing it at all is enough, since your partner's word is in front of you from the start. So nobody is ever given a puzzle twice, with anyone, and the app never has to explain why: the button is the same, and today's card is headed by whose turn it is, with the date over it and the puzzle's number only when it's the day's.

- **Each player has one list** of the puzzles they've been given, in a `Player` Durable Object (`apps/server/src/player.ts`) found by a random token in an httpOnly cookie. Words are held on both players' lists before either sees them (`apps/server/src/words.ts`). An iPhone's Home Screen app joins the list its player already has. A new phone that takes over a seat by link gets a copy of it instead, without the Down to one scores, because anyone could have opened that link.
- **An invite never has the day's puzzle in it.** Its hint is for 6-letter words from a third of the pool that's kept for invites, because nobody knows yet who will open it or what they've played. The day's puzzle comes next, if it's still new to both.
- **Partners you already have** get the day's puzzle if it's new to both of you. Otherwise the game has 6-letter words that are.
- **If a friend has seen the words in an invite**, it opens without the hint. They go first, on new words.
- **A link without a hint** has no words until someone joins. Whoever joins goes first, so they have something to do right away. The game opens by itself on the invite screen. Anywhere else, the sender stays where they are, and the start screen says who joined (`joinedElsewhere` in `store.ts`).
- **Two people are only ever one team.** Inviting each other, or sending a partner a new link, puts the game on the team they have, and phones that were on the other one follow it there.
- **A used link** says someone got there first. It tells a player who’s opened it somewhere new to ask its sender for another link, which moves their seat there, and where to find it (Your team). It offers anyone else to leave the sender a hint. Where the game is already saved, the link goes straight back to it.
- **A link into a game** (`/play`, from the menu or a waiting turn) only opens it where it’s saved. Anywhere else, it says where the partner can make a link that moves the seat.
- **One game a day with each partner counts** toward stats and streaks, the day's or an invite's. If they play both, the day's stands. Each saved result notes how long the words were, though stats don't split by it.
- **Picking another partner** on the start screen only changes what's in today's card. What one partner has and another doesn't, like a game from yesterday to finish, is at the foot of the card, which opens up to fit it and closes again (`components/Opens.tsx`).
- **Only the day's puzzle is called the daily.** A pair's game for the day on other words is an extra game on every screen, though it still counts toward their stats and streak.
- **When someone has had every puzzle there is**, they get the one they had longest ago.

`apps/server/src/partners.test.ts` has a test for each order people can join in, and `partners-orders.test.ts` tries every short order, then random long ones with four people acting at once. `ORDER_STEPS` and `ORDER_RUNS` make it look further.

Four things it can't know without accounts. A partner who opens a link in a browser they've never played in looks new. So does the second person on a shared phone. While someone moves to a new phone one team at a time, each phone only knows what's been played on it since. And if three people all play each other in one day, one of the pairs gets other words, because the day's puzzle can't be new to both twice.

## Extra games

Once a pair's game for the day is over, they can play again: 5 extra games, on 6-letter words the daily never uses. Either of you starts one from the start screen or the results, and it waits in the same place for the other. While one is going, the start screen keeps a link to the results of the day's game. Extra games have no deadline, and stay out of stats, streaks and the share card.

The words are always new to both, from the same lists.

## Games you've finished

**Your games** on the start screen opens "You & Sam": the pair's main numbers, then every game they've finished, newest first, with both words and how many turns they took (`screens/Games.tsx`). Words are spelled in plain tiles, and one nobody solved is in faded ones. Extra games are on the list too, though they stay out of the numbers. Each game opens its results, and **All stats** opens the rest of the numbers. The button at the top plays the next game with them (`components/PlayButton.tsx`, the same one the start screen has).

The team keeps which games are finished, and each game's own room keeps its words and turns, so a list comes from both (`finishedGames` in `apps/server/src/teams.ts`). It's sent 20 games at a time, so a long history doesn't wake every room. The phone keeps the newest page, so the list opens on it, and names the games it has (`?have=`) so only new ones are asked for. That also keeps opening the list cheap against the rate limit, which counts a third of the rooms asked. A game that's still going is never on it.

**All stats** has the graph of turns to solve (`TurnChart` in `components/StatNumbers.tsx`): the words you solved on each turn build out to the left, and your partner's to the right. It's one tile a word until either of you has more than 15 on one turn, when each row becomes a single block on the same scale. Counts show when a row is tapped, pointed at or focused. A word counts for whoever solved it, even if the pair didn't solve both.

## While something loads

A page takes its final shape at once, with a blank block over each thing that's still on its way. The blocks lie askew and lift one at a time. When the answer comes, each turns straight and pops off, with the number or letter already underneath (`Blank` in `packages/ui`). Where the page's shape depends on the answer, as with an invite, the logo's blocks fall into their stack instead (`WaitingPage`). `index.html` draws the same thing while the app itself loads.

Under a mouse, a button rises a little and its face tints; keys only tint, and links get a thicker underline. Touch screens have none of this. Typing a letter that isn't in your tiles gives the row a small shake (`nudge` in `lib/motion.ts`), or dims it for a moment under Reduce Motion.

A button that needs the server goes down and stays down until there's an answer (`GoButton`), and nothing else about it changes. Only after a full second does it say what it's doing, and the buttons beside it turn gray, so opening a game doesn't flash words on the way. On a touch screen the press ends a frame or two before the tap arrives, so a pressed block waits a moment before it comes up (`--let-go`). Otherwise it would bounce just as the next screen opens. A word being checked or sent has its tiles tapped along the row. Tiles turning straight or teal aren’t a wait, so the button says nothing while they do. If a two-phone game loses its connection, only Play goes down, since the rest still works. A connection can also die without closing, so a move with no answer after 10 seconds connects again, and the word stays on the rack unless the server already has it.

Quick answers show no words. After 4 seconds a wait says it's still trying, and after 10 a request gives up, so the screen can say what went wrong. The start screen, stats and Your games open on what they last showed, kept on the phone. With Reduce Motion on, nothing moves and a short line says it's loading.

When the site has used up what its Cloudflare plan allows in a day, screens say 2 Down is full and when to try again: midnight UTC, in the player's own time. The server says so when its storage stops answering (`apps/server/src/full.ts`), and the app also knows Cloudflare's own error 1027, which arrives in the server's place (`fullIn` in `apps/web/src/lib/api.ts`). At a spending limit on a paid plan it only says to try later, since that has no set end.

## Light and dark

The game follows the phone, and the menu can pin light or dark (`apps/web/src/lib/theme.ts`). Pick one and the new colors open out from the option you tapped until they fill the screen. When it's the phone that switches, one fades into the other. With Reduce Motion on, they change at once.

The menu also picks what the blocks are made of: plain, or carved wood. Wood has a light and a dark side of its own, so it goes with either theme, and it opens out from the option tapped in the same way. It's only paint, laid over the plain look by `data-blocks='wood'` on the page: the shared parts are in `packages/ui/src/wood.css`, and 2 Down's own in `apps/web/src/styles/wood.css`. The grain pictures download only once wood is picked or the menu is opened. The choice stays on the phone, and `public/theme.js` puts it on before the first paint.

## Games with the bot

Someone on their own can play whole games with a bot. It's a choice beside your partners on the start screen, and the end of the solo round offers it too. It's a game like any other: 6 letters each, taking turns, with the same tiles, hints and win. The bot thinks for a moment, puts its letters down one at a time as blank blocks, and knocks back if you knock. It goes first in every other game.

**How it plays** (`packages/game/src/bot.ts`). It gets the same view a person in its seat would, without its own word in it. Of the words that fit its hints, only some come to mind: familiar ones sooner, and more as letters fall into place. It guesses once one stands out, so now and then it misses. It never guesses from a single hint unless that placed four letters. When its hints leave only one or two words it knows, with most of the letters found and half in place, it always guesses, however rare the word. Its hints are the best of a handful it thinks of, and never put more than three new letters in place at once. Against a simulated typical player it needs 2 or 3 hints for most words and 4 or more for one in six, and the pair solves both in about 7 turns. Everything it does follows from the game's number, so a game picked up later has the same bot in it.

**Where it's played** (`apps/web/src/lib/bot-room.ts`). All on the phone. The room answers with the same messages as the server's, so the screens don't know the difference, and only two things go to the server: the words you play, to be checked, and a note for the metrics when a game starts and ends. The phone keeps the last game (`loadBotGame` in `storage.ts`), so a new phone starts over. Leave during the bot's turn and it plays on, unless that would win the game. These games count toward no stats or streaks and have no share card.

**Its words** (`tools/wordbank/src/bot.ts`, in `data/bot.json`). There are 50 games, and then they come round again. No real game or other solo game can use their words. Yours are ones the daily turned down for having a big part of themselves spelled by their own letters, which the bot won't play. The bot's are ones the daily has no use for, like plurals and past tenses.

## Down to one

A game for one player (`/down-to-one`). You see a word, and thousands of everyday words are possible. Each hint you give for it rules out the words its colors don't fit. Get down to one in as few hints as you can. You can use any letters, not just a partner's tiles, in hints of any length. Every word has at least one hint that does it alone. The words have 6 to 8 letters, and no familiar word inside to give away as a hint. About one in six does have one, and there it's off limits: no START for STARTS. After every second word comes one of the daily's, oldest first, once everyone has had 3 full days since it was played (`/api/played`). The rest are ones the daily never uses (`tools/wordbank/src/solo.ts`).

Down to one keeps your scores on the server, with your list of puzzles (`apps/server/src/down-to-one.ts`, `player.ts`). They go by the same cookie, so they're on every phone the server knows is yours, and a phone whose cookies are cleared starts over. The server plays the hints behind a score again before keeping it. The phone has a copy (`loadSolo` in `apps/web/src/lib/storage.ts`), so the game never waits: opening it brings the two up to date (`lab/solo/sync.ts`), and a score that couldn't be sent goes along then. Fewer hints is better, and then fewer letters, so a word done in one hint can still be beaten with a shorter one. `/down-to-one/words` lists your words with your best hint for each, and opening one shows every best you've had and what's left to aim for: `fewest` in `solo.json` is the length of the shortest familiar hint. The daily's words don't have one, because working it out on a phone takes too long. The results don't list hints that would do better, since that would spoil another go.

The start screen has a row for the game (`components/SoloRow.tsx`). It stays a row whoever's turn it is, so the screen doesn't move when the turn changes. Once you've cleared a word, the button into your game with a partner turns plain while they have the move, and reads **See your game**. Someone who's never played 2 Down doesn't see it: their first screen is about playing with a friend. The game is a separate file, downloaded when it's opened, and it opens in place like any other screen (`lib/lab.ts`).

## The lab

`/lab` holds experiments that aren't part of the app, in the same file as Down to one. Nothing links to it. Each experiment is one entry in `apps/web/src/lab/Lab.tsx`, with its pages under `/lab/<name>`. **What fits?** (`/lab/what-fits`) is for one player: you get a hint and its colors, and find the 1 to 4 words they fit. Nothing is saved from it.

### Games for two

A new game for two plugs into a slot, and gets the team, the live connection and everything around the game without writing any of it. It's three things:

1. **Its rules**, in `packages/lab/src/`, listed by name in `index.ts`. They're plain functions in the shape of `PairGame` (`packages/pair/src/slot.ts`): deal a game, read a move, play it, say what each player may see, and say who moves next. `next` can name one player, or say either may move, for games where both play at once.
2. **Its screen**, in a folder in `apps/web/src/lab/`. It's given its player's view, and a function that plays a move.
3. **An entry** in `apps/web/src/lab/games.ts`, with its name and a line about it.

**Same letter** (`/lab/same-letter`) is the smallest example: you each pick one of five letters in secret, until you both pick the same one.

- **With a partner**, `/lab/<name>` lists the partners this phone already has, and the game can send them its link. Each pair has one room per game, and it keeps only the game they're on. One Durable Object class, `LabRoom` (`apps/server/src/lab.ts`), runs every game in the lab, so a new one needs no migration.
- **On your own**, `/lab/<name>/both` puts both players' phones side by side. The page itself is the room, running the same rules, so nothing goes to the server except words to look up (`apps/web/src/lab/slot/both.ts`). Each phone is a frame, so it has its own size and keys. The game is gone when the page closes.

Raise a game's `version` when a change to its rules would break a saved game. Those start over, and a page that was already open asks to be loaded again. A game's words must be ones the daily can never use, and it mustn't use chance except from its `seed`.

Games in the lab count toward no stats, and send no notifications. Leaving a team takes a player's name out of its lab rooms too, and they're deleted along with the team.

### The hint party (prototype)

A game for 3 to 8 phones at `/lab/party`, which nothing in the app links to. One player can't see the word, and everyone else secretly spells a hint from the same tiles. Matching hints cancel out, the rest show one at a time, shortest first, and the guesser gets one guess at each. The guesser scores for getting it, and so does whoever's hint was showing.

The rules are in `packages/game/src/party.ts`. A `Party` Durable Object per party (`apps/server/src/party-object.ts`) holds the game and sends each phone its own view, so the guesser's phone never receives the word. It also plays for the robots, which fill empty places so one person can try it. A party is deleted once everyone leaves, or a day after its last move.

Its words (`data/party.json`, rebuilt with `pnpm party:words`) are ones the daily scheduler always refuses, so a round can't spoil a real answer.

## Leaving and deleting

Leaving a team deletes that player's name, seat and notifications, in the team and in every game room. The partner keeps the games and can invite someone back. Once both have left, or nobody has opened the team for 400 days, its alarm deletes the rooms and then the team. The metrics rows stay, since they hold no names. So do each player's list of puzzles and Down to one scores, until they've gone unused for 400 days. `/privacy` says all this to players.
