# Clubs (playclubs.net) - Version 2
(one page: the game, a menu, and the About, Rules, FAQs, Leave a Tip and Privacy sections below it)

Clubs is a trick-taking card game in which club cards decide the score. In a standard game where you face off against 3 opponents, all 4 players start their score at 100 and fight to win points. Points can be won or lost through each round as players hit or miss their safe zones. End the round inside your zone to win points. Miss it, and every club costs you!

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
js/rules.js       pure rules: deck, dealing, follow-suit and the no-club-lead rule, book winner, zone rotation, scoring, rankings
js/names.js       player names picked at random for every game
js/settings.js    player settings (confirmation and tips, sound, Expert Mode) saved in localStorage
js/sound.js       sound effects made live with Web Audio (no audio files)
js/ai.js          opponent card choice (plays toward the safe zone it was issued)
js/engine.js      game state machine (rounds, safe zones, books, leaders). No DOM.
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
   **No club lead in book 1.** The first book of every round cannot be led with a club: `legalCards(hand, leadSuit,
   noClubLead)` in `rules.js` drops the clubs when leading with `noClubLead` set. The engine sets it while
   `state.bookNumber === 0` and passes the same flag to both AIs (`chooseCard`, `chooseCardSearch`), so the human's
   playable cards and every computer pick follow it. A leader whose whole hand is clubs may still lead one. Clubs can
   lead every later book, and can still only be played off-suit when you cannot match the leading suit. The tooltip
   for a blocked club is "Clubs can't lead the start of a round." (`MSG_NO_CLUB_LEAD` in `game.js`).
4. **Safe zones are issued, not chosen.** There is no bidding. At the start of every round each player is given
   a safe zone: **0-2**, **3-4** or **5-6** clubs, and one player has **no zone**. In round 1 the Dealer has no zone,
   West gets 0-2, North 3-4 and East 5-6. The pattern moves one seat clockwise each round (round 2: West has no
   zone, North 0-2, East 3-4, Dealer 5-6), so over four rounds every player holds each zone once and sits one
   round out with no zone. Zones show on every scorecard ("Zone 3-4 - Won: 1"). The game is always four players
   (`zonesForRound` in `rules.js`).
5. **Scoring.** Every club you win is worth 10 points. Everyone starts a game on 100 points. A game is always
   4 rounds. Beginner plays one game; Expert Mode plays two, each starting everyone back on 100, and the highest total wins (the two game scores
   added up, see Settings). Rewards grow as the zone gets harder to hit:
   - Zone **0-2**: finish with no clubs **+20**, or with 1 or 2 clubs **+10**.
   - Zone **3-4**: finish with 3 or 4 clubs **+30**.
   - Zone **5-6**: finish with 5 or 6 clubs **+50**. 7 clubs misses the zone and costs 70.
   - Otherwise every club you won costs **10** points. Winning no clubs never costs anything.
   - No zone: every club you win costs 10 points (the same, without the safety net). Winning no clubs scores 0.
   Examples: 0-2 / won 0 = +20, 0-2 / won 2 = +10, 0-2 / won 3 = -30, 3-4 / won 4 = +30, 3-4 / won 0 = 0,
   3-4 / won 2 = -20, 5-6 / won 6 = +50, 5-6 / won 7 = -70, 5-6 / won 4 = -40, no zone / won 2 = -20. Scores never end below 1 or above 199.
   **100-point cap rule:** after each round, a total of 0 or less, or 200 or more, goes straight back to 100
   (`applyCap` in `rules.js`, applied in `finishRound` in `engine.js`). Anything beyond the limit is lost. The scorecard shows the
   round's result first and then the bounce; in the round summary that round's value is shown in blue (the colour key under the table explains it).
   Scoring lives in `scoreZone` (`rules.js`). The AI weighs cards in *clubs* (points / 10): `zoneUtility`.
6. **Scorecards** show `Zone` and `Won` live, plus Score. Inside your zone both turn green with a check mark. Over the zone they turn red and the Zone gets a red triangle (up). Short of the zone with at least one club won they turn red and the Zone gets a red triangle (down); with no clubs won yet they stay plain. A zone that allows 0 clubs (0-2) also stays plain until a club has been played into a finished book this round (or the round ends), so it never lights up for nothing; winning clubs inside the zone is green as usual (`UI.setRoundProgress` in `ui.js`, called from `game.js`). The Won value never has a triangle. With no zone, only the Won value turns red once a club is won (`refreshZoneState` in `ui.js`, `data-bid-state` in the CSS).
   Round Points appear only in the round summary dialog. The round summary has one line under the table: "X wins the round." (ties name everyone;
   the highest points that round), or "X wins the game." after the last round (the highest total; "X and Y tie for the win." on a tie).
   A colour key follows it: green Inside Zone(+), red Outside Zone(-), blue Bounce(100↺); a round that caused a bounce is blue in the ROUND column.
   The Beginner final scoreboard shows the same key; the Expert final (game totals only) does not.
7. **Final ranking** uses shared places when game points are equal (1st, 1st, 3rd, 4th). Totals include the bounces, so
   they can differ from the sum of the rounds.

## Suit icons and player names

- The four suit icons live in one place: the `<symbol>` block at the top of `index.html` (`#s-clubs`, `#s-diamonds`,
  `#s-hearts`, `#s-spades`, 240x240 viewBox). Cards and the table watermark all `<use>` them, and colour comes from CSS.
  Red cards also colour their rank letters (`.card.red .val`).
- `js/names.js` holds the name list: every retired Atlantic hurricane name plus the six current rotating lists
  (224 names). `pickNames` gives each game four different names; the human (dealer seat) gets a name of 6 letters
  or fewer so it fits the scorecard. `R.setPlayerNames` pushes them into `SEAT_NAME` / `SEAT_TITLE`, which
  every dialog and scoreboard reads ("Name (You)" for the human). `SEAT_SHORT` holds the plain names for the south scorecard and the "Your Hand (Name)" label. With `?seed=N` the names are reproducible too.

## Zone badge

A small target icon (`#s-zone` in the sprite, `.zone-badge` in the CSS) sits on the top-right corner of every scorecard
that holds a safe zone this round, so there are always three on the board (the player with no zone has none). It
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
  Off = **Beginner**: 1 game of 4 rounds. The computer plays toward its own safe zone using the odds, but each computer player also makes
  `randomPlays` (1) random legal play(s) per round, at a book it does not announce, so a new player can beat it. The human dealer seat is never affected.
  On = **Expert**: 2 games of 4 rounds (8 rounds), no random plays; the computer looks ahead (`chooseCardSearch` in `ai.js`): for each legal card it deals the unseen
  cards 60 random ways, plays the round out and keeps the card with the best average score. Ties are allowed in both modes.
  Zones and leaders keep rotating every round, and game 2 starts the pattern again. Each game starts everyone on 100 points
  (`gamePoints` resets at round 5; `gameTotals` keeps each finished game's score and `overall()` adds them up; the 100-point cap works inside each game).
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
| `phip` (card flick, ~50 ms) | a safe zone is issued to a scorecard (not for the player with no zone) |
| `slide` (the `shhhuuu` swish at half length, ~300 ms, pitch varies a little each time) | each card slides onto the felt |
| `shhhuuu` (rising then falling swish, ~500 ms) | the pile of four cards slides to the winner |

Settings has a **Sound Effects** on/off switch (saved with the other settings; turning it on plays a sample `phip`). Browsers keep
audio locked until the first tap or click, so effects before that are skipped. `?fast=1` is silent. To change how an effect sounds,
edit its recipe or `Sound.LEVEL` / `Sound.TRIM` in `sound.js`. `sounds-preview/*.wav` are renders of the three effects you can play in any player.

## Simulator and AI

`node tools/simulate.js [--games N] [--random N]` (`--random` = random plays per computer player per round, as in Beginner) plays thousands of full games and reports, for each slot, the average points per round and
how often the zone is hit, plus the spread of final scores, ties and seat fairness. The AI plays each card toward
its zone (or just avoids clubs with none) and ignores everyone else's. Measured with 8000 games, average points
per round: 0-2 -0.5 (hit 71%), 3-4 -2.0 (hit 33%), 5+ -1.8 (hit 13%), no zone -13.7 (these were measured before the x10 scoring and the 5-6 change). With the 5-6 zone (3000 games, points per
round): 0-2 -1.8 (hit 69%), 3-4 -2.3 (hit 30%), 5-6 -7.3 (hit 9%, was -3.1 and 12% as 5+), no zone -14.8. 5-6 is now clearly the hardest zone; if it
feels too harsh, raise its `reward` in `ZONES` (`rules.js`). With the 100-point cap (2000 games): average final 88 (sd 39), first-to-last gap 80
(110 without the cap), a tie for first about 15%, and each seat wins about a quarter of the games. A player is sent
back from 0 about 0.4 times per 4-round game (the earlier 8-round carry-over version: about 1.3 bounces per game; resetting each game cut that to about 0.85) and back from 200 only about once in 25 games.
In comparison tests (computer players unaware of the cap), the player in last place at halfway went on to win
5.7% of 4-round games (2.3% without the cap) and 11.8% of 8-round games (2.8% without; odds-based computer players used for those).

## Next steps toward iPhone / Android

Wrap with Capacitor (`npm i @capacitor/core @capacitor/cli`, `npx cap init`, point `webDir` at this
folder or a copy of it). The viewport meta, safe-area insets and touch handling are already in place.

## Felt texture

The green felt is an embeddable SVG image that is designed to be used as a repeatable pattern having no seams or visual areas of repetition. The back of playing cards are also designed having an embeddable svg pattern.