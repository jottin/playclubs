# Clubs (playclubs.net) - Version 5.1
(one page: the game, a menu, and the About, Rules, FAQs, Leave a Tip and Privacy sections below it)

Clubs is a trick-taking card game in which club cards decide the score. In a standard game where you face off against 3 opponents, all 4 players start their score at 100 and fight to win points. Points can be won or lost through each round as players stay inside or go over their zone. End the round inside your zone to win points. Go over it, and your clubs start to add up against you!

A 4-player card game: you (the Dealer) against three AI opponents (West, North, East).
Plain HTML, CSS and JavaScript. No build step, no dependencies.

## Run it

Open `index.html` in a browser, or serve the folder:

```
npm start          # npx serve .
npm test           # rules + AI + full-game simulations (Node 18+)
npm run build:single   # writes dist/clubs.html, one self-contained file
```

## Project layout

```
index.html        the game, the page sections below it (About, Rules, FAQs, Leave a Tip, Privacy), SVG suit icons
css/styles.css    all styling; layout sizes come from the variables at the top
js/rules.js       pure rules: deck, dealing, follow-suit and the clubs-cannot-lead-until-played rule, book winner, zone rotation, scoring, rankings
js/names.js       player names picked at random for every game
js/settings.js    player settings (confirmation and tips, sound, Expert Mode) saved in localStorage
js/sound.js       sound effects made live with Web Audio (no audio files)
js/ai.js          opponent card choice (plays toward the zone it was issued)
js/engine.js      game state machine (rounds, zones, books, leaders). No DOM.
js/ui.js          rendering, card animations, dialogs, tooltips. No rules.
js/game.js        glue: runs the timing sequence between engine and UI
js/nav.js         menu, links to the page sections, Back to the game button (see "Page sections and menu")
js/pwa.js         registers the offline service worker (https or localhost only)
sw.js             service worker: network first, saved copy only when offline (bump CACHE on every release)
manifest.webmanifest, icons/, favicon.svg, og-image.png   home-screen app, icons and share preview
tests/            node:test suites, including 300 simulated full games
tools/            single-file build and the self-play simulator
```

The engine and rules never touch the DOM, so they can be reused as-is in a
React Native / Capacitor / Flutter-WebView wrapper or tested headlessly.

## Dev URL switches

`?seed=123` repeatable shuffles - `?fast=1` ~20x faster animations -
`?auto=1` AI plays the dealer and dialogs confirm themselves.

## Rules as implemented (confirmed or clarified by the game's author)

1. **Who wins a book.** If no other player matched the leading suit, the leader wins, whatever the ranks.
   If a club was led and matched, the highest club wins (non-clubs played to it cannot win).
   If any other suit was led and matched, the highest card of the *leading suit* wins; clubs and off-suit
   cards can never win it, however high they are. The dialog has just three explanations:
   "By playing the highest-ranked card of the leading suit.", "By leading the round without any player
   matching suit." and "By playing the highest-ranked club card."
2. **Who leads next.** The book winner.
3. **Round leaders.** West, North, East, then the Dealer (the human player) in round 4
   (`leaderForRound` in `rules.js`). The unmatched-lead rule applies to every suit, clubs included.
   **Clubs cannot lead until a club has been played.** No book can be led with a club until a club card has been played
   into a book in the round, which also means the first book of a round is never led with a club. `legalCards(hand,
   leadSuit, noClubLead)` in `rules.js` drops the clubs when leading with `noClubLead` set. The engine sets it with
   `clubsLocked()` (no club in `state.played` yet this round) and passes the same flag to both AIs (`chooseCard`,
   `chooseCardSearch`, which also tracks it while it plays out future books), so the human's playable cards and every
   computer pick follow it. A leader whose whole hand is clubs may still lead one. Once a club has been played (for
   example, discarded because a player could not match the leading suit), clubs can lead every later book, and can still
   only be played off-suit when you cannot match the leading suit. The tooltip for a blocked club is "Clubs can't lead
   until a club has been played." (`MSG_NO_CLUB_LEAD` in `game.js`).
4. **The zone is issued, not chosen.** There is no bidding. At the start of every round three players are issued
   the same zone, **0-2** clubs, and one player has **No-Zone**. In round 1 the Dealer has No-Zone; the pattern moves one
   seat clockwise each round (round 2: West has No-Zone, and so on), so over four rounds every player sits one round out with
   No-Zone. The game is always four players (`zonesForRound` in `rules.js`).
5. **Scoring.** Everyone starts a game on 100 points. A game is always 4 rounds. Beginner plays one game; Expert Mode plays two,
   each starting everyone back on 100 with empty Over counts, and the highest total wins (the two game scores added up, see Settings).
   The fewer clubs you win, the more you score:
   - Zone **0-2**: no clubs **+30**, 1 club **+20**, 2 clubs **+10**.
   - 3 or more clubs: **0** points for the round, and every club won that round is added to the player's **Over count**. The count
     carries from round to round within a game. Each time it reaches **6**, **30** points are lost at the end of that round and the
     count drops by 6 (a round that takes it to 12 costs 60; the remainder carries over). Clubs won inside the zone (1 or 2) never
     join the count. Example: Over count 4, then 6 clubs won = 10, so -30 and 4 carries over (`scoreZoneRound` in `rules.js`).
   - No-Zone: no points are earned, and **every** club you win is added to your Over count, with exactly the same rules as above (reach 6: -30
     and the count drops by 6; a held 5 plus 7 clubs = 12 costs 60). The only points a player with No-Zone can lose come from the count.
   Examples: 0-2 / won 0 = +30, 0-2 / won 1 = +20, 0-2 / won 2 = +10, 0-2 / won 4 = 0 (Over +4), No-Zone / won 2 = 0 (Over +2),
   No-Zone / won 6 with an empty count = -30.
   **Bounce:** after each round, a player who drops to 50 or below gets **100 points added back** to their score (50 becomes 150, 30 becomes 130; `applyCap` and
   `BOUNCE_BONUS` in `rules.js`, applied in `finishRound` in `engine.js`). It happens once per round, and there is no upper limit. The scorecard shows the
   round's result first and then the bounce; in the round summary that round's value is shown in blue (the colour key under the table explains it).
   The AI weighs cards in *clubs* (points / 10): `zoneUtility` charges each club outside the zone at 5 points, the Over count's average cost.
6. **Scorecards** show two lines of numbers plus Score. A player holding the zone sees `In-Zone` (clubs won this round while still inside
   the zone: 0, 1 or 2) and `Over` (the Over count). A green check mark follows In-Zone while the player is inside the zone, and for 0 clubs
   it only turns green once a club has been played into a finished book this round (or the round ends), so it never lights up for nothing
   (`UI.setRoundProgress` in `ui.js`, called from `game.js`). A third club takes the player out of the zone: In-Zone goes back to 0 with a triangle,
   and every club won this round is added to Over (while the round is being played, Over shows the count plus those clubs; at the round's end it
   shows the count after any penalty). The player with No-Zone sees `No-Zone` (clubs won this round) and `Over` (the held count
   plus every club won this round; at the round's end, the count after any penalty), because with No-Zone every club joins the count. Check marks and triangles only ever follow the first value. `UI.setZone`, `UI.setWon`, `UI.setTally` and `refreshZoneState`
   in `ui.js` drive it; the labels are swapped from code, and the CSS keys off `data-bid-state`, `data-zone`, `data-lvl` and `data-over-lvl` on the scorecard.
   **Scorecard colours** follow the points at stake, never a single club: an Over count of 3, 4 or 5 is orange (`--warn: #ffcc66`, including a count carried into a new round),
   6 or more is red (the -30 penalty), and 6 or more that takes the game score to 50 or below is blue (a +100 bounce follows); 0, 1 or 2 stays white, and the green check mark is
   unchanged. `overLevel` in `ui.js` decides it. `data-lvl` colours the zone number and the triangle (they keep the round's red or blue until the next deal) and `data-over-lvl`
   colours the Over number (after the round: orange for a carried 3, 4 or 5, otherwise white). With No-Zone the number only takes a colour once a club has been won this round.
   Round Points appear only in the round summary dialog (Player, Zone, Over, Round, Game). Zone is the number of clubs won that round, and a small target icon follows the name of each player who held the
   0-2 zone. Over is the count carried into the next round (for every player, including the one with No-Zone). A round total is red only when it is below 0.
   The round summary has one line under the table: "X wins the round." (ties name everyone;
   the highest points that round), or "X wins the game." after the last round (the highest total; a tie in points goes to the player who won fewer clubs, see Tiebreaker below; "X and Y tie for first place." only if still level).
   A colour key follows it: green (+) In-Zone, red (−) Over, blue (−) Bounce +100; a round that caused a bounce is blue in the ROUND column.
   The Beginner final scoreboard shows the same key; the Expert final (game totals only) does not.
7. **Final ranking and Tiebreaker.** Players are ranked by points. When players are level on points, the player who won the **fewest clubs over the whole game**
   (both games added together in Expert Mode) ranks higher, because the game rewards winning fewer clubs. It applies to every tied place (1st, 2nd and 3rd), and no
   points or scoring rules change. Players still level on both points and clubs share a place (1st, 1st, 2nd, 3rd: the next place follows on, nothing is skipped), so a
   tie for the last spot shows as 3rd and 3rd and **4th place can never be shared**. Clubs never outrank points; they only decide ties. There is no second tiebreaker. `R.rankPlayers(totals, clubs)` does the sorting; the
   clubs come from `game.overallClubs()` (every finished round's `history[].clubs`). The final scoreboard shows each total with the clubs next to it (`170 ♣2`).
   Totals include the bounces, so they can differ from the sum of the rounds. Measured with `tools/simulate.js`: a tie for first on points happens in about 16% of Beginner
   games and 9% of Expert games; after the fewest-clubs tiebreak that falls to about 4.2% and 0.9%. Nobody's seat advantage changes.
8. **The human player is always "You"** (south scorecard, "Your Hand", round summary, dialogs, final scoreboard); only the three computer players get random names.

## Suit icons and player names

- The four suit icons live in one place: the `<symbol>` block at the top of `index.html` (`#s-clubs`, `#s-diamonds`,
  `#s-hearts`, `#s-spades`, 240x240 viewBox). Cards and the table watermark all `<use>` them, and colour comes from CSS.
  Red cards also colour their rank letters (`.card.red .val`).
- `js/names.js` holds the name list: every retired Atlantic hurricane name plus the six current rotating lists
  (224 names). `pickNames` gives each game random names for the three computer players. The human (dealer seat, the south
  player) has no name and always reads "You" (scorecard, dialogs, round summary and final scoreboard); the hand
  label reads "Your Hand". `R.setPlayerNames` pushes the computer names into `SEAT_NAME` / `SEAT_TITLE` / `SEAT_SHORT`. With `?seed=N` the names are reproducible too.

## Zone badge

A small target icon (`#s-zone` in the sprite, `.zone-badge` in the CSS) sits on the top-right corner of every scorecard
that holds a zone this round, so there are always three on the board (the player with No-Zone has none). It
pops on as each zone is issued and is driven by `data-zone` on the scorecard. Whether a player is currently inside
their zone is still shown by the green zone text and the check mark.

## Status area

`#status` is a full-board overlay holding one div per item: `#status-brand` (the brand and version label), `#status-round`,
`#status-book`, `#status-lead` and `#status-zone`. By default the brand sits top-left and the other four stack
bottom-left. To move any item to a corner, add one class to its div in `index.html`: `at-tl`, `at-tr`, `at-bl` or
`at-br` (see "Status area" in `css/styles.css`; `--status-edge` sets the margin). An item with no text hides itself.
`UI.setStatus({round, book, lead, zone})` fills them; a plain string goes to "lead".

## Settings

The "Settings" button (bottom-right of the board, `#settings-btn`) opens a dialog (`#settings-layer`); the game pauses while it is open.
Close with the button, Esc or a tap outside. Values are saved in localStorage (`js/settings.js`) when the browser allows it.

- **Confirmation and Tips** (on/off switch): shows the dialog after each book and the hand-area tooltips ("Please wait for your turn.", the follow-suit message, and "Clubs can't lead the start of a round."). Off skips the dialog (the cards just pause, then slide to the winner) and hides the tooltips. It is independent of the mode.
- **Expert Mode** (on/off switch, off by default) picks the mode (`LEVELS` in `rules.js`; `levelFor(expertMode)`).
  Off = **Beginner**: 1 game of 4 rounds. The computer plays toward the zone it was issued, but each computer player also makes
  `randomPlays` (1) random legal play(s) per round, at a book it does not announce, so a new player can beat it. The human dealer seat is never affected.
  On = **Expert**: 2 games of 4 rounds (8 rounds), no random plays; the computer looks ahead (`chooseCardSearch` in `ai.js`): for each legal card it deals the unseen
  cards 60 random ways, plays the round out and keeps the card with the best average score. Ties are allowed in both modes.
  Zones and leaders keep rotating every round, and game 2 starts the pattern again. Each game starts everyone on 100 points
  (`gamePoints` resets at round 5; `gameTotals` keeps each finished game's score and `overall()` adds them up; the bounce works inside each game, and the Over counts reset too).
  What Expert Mode shows differently: the scorecards read "Score: 180|50" in game 2 (game 1's final score, a divider, then the current game 2 score, each part in its own span); the status area shows
  "Round 2 of 4" and "Game 1 of 2" instead of "Book 3 of 7"; the round summary is titled "Round 2 of game 1 complete" with a "Game 1" / "Game 2" column and a
  "Start Game 2" button after game 1; the final scoreboard has Game 1, Game 2 and Total columns. Beginner shows none of these.
  - Changing the switch shows a bold note ("Enabling Expert Mode will reset the game to 2 playable games. Press the close button to continue." or
    "Disabling Expert Mode will reset the game to 1 playable game. ...") and the game restarts when the dialog closes (the page reloads; the setting is saved first).
    Switching it back before closing does nothing.
  - To make Beginner stronger or weaker, change `randomPlays` in `LEVELS[0]` (0 = none, 2 = more). In 2000 simulated games a careful player won about 27% at 1
    (25% is even) and about 32% at 2.
  - Settings saved by older builds are migrated: Hard Mode on (or old slider level 3) becomes Expert Mode on; everything else becomes off.

## Page sections and menu

Everything is on the one `index.html`, so moving around the page never restarts a game. Under the game (`#app`) sits `#site`, holding
five cards: `#about`, `#rules`, `#faqs`, `#leave-tip` and `#privacy`. The copy is plain HTML in `index.html`; edit it there.
The rules and FAQs are also kept in the "Clubs Official Game Rules" doc and PDF, which have to be updated by hand to match.

- **Menu.** `#menu-btn` (fixed, top-right) opens `#site-menu`, whose links are `#about`, `#rules`, `#faqs`, `#leave-tip`, `#privacy` and `#top` (the game).
  Any link to a place on the page (the menu, the "rules" links in the text, the tip buttons) scrolls there; `js/nav.js` does the scrolling and puts the section in the
  address (`playclubs.net/#rules`) without adding history entries. A link to a section loads the page and scrolls there once the preloader is gone (`ClubsNav.ready()`, called by `game.js`).
- **Back to the game.** `#to-top` (fixed, bottom-right) appears once the game has scrolled out of view and scrolls back to it.
- **Dialogs.** While a full-screen dialog is open (`.layer.full`: settings, round summary, final scoreboard, "Enjoying the game?") the menu and Back button are hidden, the page cannot scroll,
  and section links are ignored; if a dialog opens while the page is scrolled down, the page goes back to the game. The book confirmation sits over the hand area only (`#book-layer`), so it does not lock anything.
- **Preloader.** `html.loading` stops the page scrolling until `game.js` calls `ClubsNav.ready()`.
- **Wide screens.** Above 1180px the menu and Back buttons line up with the board column (see the end of `css/styles.css`).
- **Steady height on touch devices.** Phone and tablet browsers (Chrome on iOS in particular) make the window taller while the toolbars slide away during scrolling, which would resize the game.
  The game is sized from `--svh` (`1svh` by default). On touch screens (`pointer: coarse`) `nav.js` sets `--svh` in pixels while the page is scrolled, using the smallest window height seen,
  and removes it again at the top of the page or when the device is turned.
- **Email address.** The FAQs address is only put together when "Show email address" is tapped, so it is not in the page for bots to read.
- **"Enjoying the game?"** (`UI.showEnjoyDialog`) shows once, at the start of the third game (after two finished games, in either mode). Its tip button and FAQs link close it and then scroll to `#leave-tip` and `#faq-contact`.

## Deal button

Each game waits at a **Deal** button (`#deal-btn`, centred in the hand area, which is empty until the cards are dealt) before the first
round is dealt, so a tap always comes before the first sound and browsers allow audio from the start. It also gives you a moment to
change Settings before a game begins. `?auto=1` presses it for you.

## Sound effects

`js/sound.js` builds the three effects from filtered noise with the Web Audio API, so there are no audio files and it works from file://:

| Effect | When it plays |
|---|---|
| `phip` (card flick, ~50 ms) | a zone is issued to a scorecard (not for the player with No-Zone) |
| `slide` (the `shhhuuu` swish at half length, ~300 ms, pitch varies a little each time) | each card slides onto the felt |
| `shhhuuu` (rising then falling swish, ~500 ms) | the pile of four cards slides to the winner |

Settings has a **Sound Effects** on/off switch (saved with the other settings; turning it on plays a sample `phip`). Browsers keep
audio locked until the first tap or click, so effects before that are skipped. `?fast=1` is silent. To change how an effect sounds,
edit its recipe or `Sound.LEVEL` / `Sound.TRIM` in `sound.js`. `sounds-preview/*.wav` are renders of the effects you can play in any player.

## Simulator and AI

`node tools/simulate.js [--games N] [--random N]` (`--random` = random plays per computer player per round, as in Beginner) plays thousands of full games and reports, for each slot, the average points per round and
how often the zone is held (0-2 clubs), plus the spread of final scores, ties and seat fairness. The AI plays each card toward
its zone (or just avoids clubs with none) and ignores everyone else's. Measured with 6000 games under the version 4 scoring (Beginner-style random plays):
0-2 averages +12.2 per round (inside the zone 67% of the time), No-Zone -5.0 (only Over penalties), clubs won per player-round 1.75, and 43% of rounds end with no clubs.
Average final 138 (sd 34), first-to-last gap 75, a tie for first on points about 16% (about 4% after the fewest-clubs tiebreak), each seat wins about a quarter of the games, and a bounce (50 or less, +100)
happens about once in 4 games (0.25 per game). Scores climb above 100 on average because the zone pays far more than the penalties take; a game with no bounce tops out at 190
(three zone rounds at +30 and one No-Zone round with no clubs), but a bounce can push it higher: 200 is reachable (a player falls to 40, bounces to 140, then wins two more +30 rounds), and the theoretical ceiling is 230 (12 clubs won in one round, then three +30 rounds), which is practically out of reach. Nothing bounces from above. A 30-point loss from the Over count
happens about 2.5 times per game across the four players. Compared with version 3: the player with No-Zone is about 16 points behind the others after
round 1 instead of about 30, and still wins as often as any seat. In Expert Mode ties for first on points are about 9% (about 1% after the tiebreak).

## Next steps toward iPhone / Android

Wrap with Capacitor (`npm i @capacitor/core @capacitor/cli`, `npx cap init`, point `webDir` at this
folder or a copy of it). The viewport meta, safe-area insets and touch handling are already in place.

## Felt texture

The green felt is an embeddable SVG image that is designed to be used as a repeatable pattern having no seams or visual areas of repetition. The back of playing cards are also designed having an embeddable svg pattern.