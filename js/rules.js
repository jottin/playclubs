/*
 * CLUBS - pure game rules (no DOM, no timers).
 * Works in the browser (window.ClubsRules) and in Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClubsRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUITS = ['clubs', 'diamonds', 'spades', 'hearts'];
  const SUIT_CODE = { clubs: 'C', diamonds: 'D', spades: 'S', hearts: 'H' };
  const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }; // Aces high, 2s low

  // Clockwise order around the table, starting with the dealer (bottom of the screen).
  // Bottom -> left -> top -> right is clockwise on screen.
  const SEATS = ['dealer', 'west', 'north', 'east'];
  // Display names. These are plain objects that setPlayerNames() rewrites at the start of every game
  // (the game picks random names for the three computer players); the defaults below are what you see without that.
  // The human (dealer seat, the south player) never gets a name: it is always "You" (scorecard, dialogs, summaries).
  const SEAT_NAME = { dealer: 'You', west: 'West', north: 'North', east: 'East' };
  const SEAT_TITLE = { dealer: 'You', west: 'Player West', north: 'Player North', east: 'Player East' };
  // SEAT_SHORT is the plain name used on the scorecards; it only differs from SEAT_NAME for the default (unnamed) players.
  const SEAT_SHORT = { dealer: 'You', west: 'West', north: 'North', east: 'East' };
  const DEFAULT_NAMES = { name: Object.assign({}, SEAT_NAME), title: Object.assign({}, SEAT_TITLE), short: Object.assign({}, SEAT_SHORT) };

  // names = { dealer: 'Hugo', west: 'Ida', ... }. Only the three computer players take their names from the list;
  // the human (dealer seat) stays "You".
  function setPlayerNames(names) {
    SEATS.forEach((seat) => {
      if (seat === 'dealer') return;
      SEAT_NAME[seat] = names[seat];
      SEAT_TITLE[seat] = names[seat];
      SEAT_SHORT[seat] = names[seat];
    });
  }
  function resetPlayerNames() {
    SEATS.forEach((seat) => {
      SEAT_NAME[seat] = DEFAULT_NAMES.name[seat];
      SEAT_TITLE[seat] = DEFAULT_NAMES.title[seat];
      SEAT_SHORT[seat] = DEFAULT_NAMES.short[seat];
    });
  }

  const CARDS_PER_PLAYER = 7; // 4 players
  const BOOKS_PER_ROUND = CARDS_PER_PLAYER;
  const ROUNDS = 4; // every player leads one round (and holds each zone once); this is one "game"

  // Difficulty levels. The Settings dialog has one switch, Expert Mode: off = Beginner (the default), on = Expert.
  //   Beginner  1 game (4 rounds). Plays toward its own zone using the odds, but every computer player also plays one
  //             random legal card at a random book in every round (randomPlays: 1), so the opponents are beatable and a
  //             new player can learn the game. (Simulated: a careful player wins about 27% against the same look-ahead-free
  //             opponents with 1 random play, about 32% with 2.)
  //   Expert    2 games (8 rounds). search: 60. Never plays at random. Looks ahead: for every legal card it deals the unseen
  //             cards 60 random ways, plays the round out, and picks the card that scores best on average. About 20 points
  //             a game better than the odds-only player.
  // (`mistakes` is the chance a computer player plays a random legal card on any turn; the old Easy level used 0.25. No level
  // uses it now, but the engine and simulators still support it.)
  const LEVELS = [
    { id: 1, label: 'Beginner', games: 1, rounds: ROUNDS, mistakes: 0, search: 0, randomPlays: 1 },
    { id: 2, label: 'Expert', games: 2, rounds: ROUNDS * 2, mistakes: 0, search: 60, randomPlays: 0 },
  ];
  const DEFAULT_LEVEL = 1;
  function levelInfo(id) {
    return LEVELS.find((l) => l.id === id) || LEVELS[DEFAULT_LEVEL - 1];
  }
  function levelFor(expertMode) {
    return expertMode ? LEVELS[1] : LEVELS[0];
  }

  function makeCard(suit, rank) {
    return Object.freeze({
      id: SUIT_CODE[suit] + rank,
      suit: suit,
      rank: rank,
      label: RANK_LABEL[rank] || String(rank),
    });
  }

  function createDeck() {
    const deck = [];
    for (const suit of SUITS) for (let rank = 2; rank <= 14; rank++) deck.push(makeCard(suit, rank));
    return deck;
  }

  function shuffle(list, rng) {
    const random = rng || Math.random;
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 7 cards each; the other 24 are set aside face-down and unused this round.
  function deal(rng) {
    const deck = shuffle(createDeck(), rng);
    const hands = {};
    SEATS.forEach((seat, i) => {
      hands[seat] = deck.slice(i * CARDS_PER_PLAYER, (i + 1) * CARDS_PER_PLAYER);
    });
    return { hands: hands, setAside: deck.slice(SEATS.length * CARDS_PER_PLAYER) };
  }

  function nextSeat(seat) {
    return SEATS[(SEATS.indexOf(seat) + 1) % SEATS.length];
  }

  // The seat on a player's right (counter-clockwise neighbour).
  function rightOf(seat) {
    return SEATS[(SEATS.indexOf(seat) + SEATS.length - 1) % SEATS.length];
  }

  // Round 1: the player left of the dealer (West) leads. Each later round is led by the next
  // player clockwise: West, North, East, then the Dealer (the single human player) in round 4.
  function leaderForRound(roundIndex) {
    let leader = 'west';
    for (let i = 0; i < roundIndex; i++) leader = nextSeat(leader);
    return leader;
  }

  // Must follow the leading suit if possible; otherwise anything (clubs included).
  // With noClubLead (no club has been played yet this round, which includes the whole first book) the leader may not lead a club,
  // unless the whole hand is clubs.
  function legalCards(hand, leadSuit, noClubLead) {
    if (!leadSuit) {
      if (noClubLead) {
        const rest = hand.filter((c) => c.suit !== 'clubs');
        if (rest.length) return rest;
      }
      return hand.slice();
    }
    const follow = hand.filter((c) => c.suit === leadSuit);
    return follow.length ? follow : hand.slice();
  }

  /*
   * Decide who wins a completed book.
   *   plays = [{ seat, card }, ...] in play order (plays[0] is the lead)
   *
   * Rules as implemented:
   *   - if no other player matched the leading suit, the leader wins (whatever the ranks)
   *   - a book led by a club is won by the highest club
   *   - a book led by any other suit is won by the highest card of the LEADING suit; clubs and off-suit
   *     cards played to it can never win it
   * Every card in a suit has a different rank, so a book always has exactly one winner.
   */
  function resolveBook(plays) {
    if (!plays || !plays.length) throw new Error('resolveBook needs at least one play');
    const leadSuit = plays[0].card.suit;
    const clubs = plays.filter((p) => p.card.suit === 'clubs').length;

    // Nobody else could match the leading suit: the leader wins, whatever the ranks.
    if (!plays.slice(1).some((p) => p.card.suit === leadSuit)) {
      return { winner: plays[0].seat, reason: 'uncontested-lead', clubs: clubs, winningCard: plays[0].card };
    }

    const contenders = plays.filter((p) => p.card.suit === leadSuit);
    const top = Math.max.apply(null, contenders.map((p) => p.card.rank));
    const best = contenders.filter((p) => p.card.rank === top);
    const win = best[0];
    return { winner: win.seat, reason: leadSuit === 'clubs' ? 'highest-club' : 'highest-lead-suit', clubs: clubs, winningCard: win.card };
  }

  // Wording for the book confirmation dialog.
  function describeBook(result) {
    const text = {
      'highest-lead-suit': 'By playing the highest-ranked card of the leading suit.',
      'uncontested-lead': 'By leading a suit that no other player could match.',
      'highest-club': 'By playing the highest-ranked club card.',
    }[result.reason];
    return { title: SEAT_TITLE[result.winner] + ' won the book!', text: text };
  }

  /*
   * Zone and scoring (version 5).
   * Nobody bids: at the start of each round every player but one is ISSUED the same zone, 0-2, and one player gets none.
   * Everyone starts the game with 100 points.
   *   zone 0-2   finish with no clubs  +30   |   1 club  +20   |   2 clubs  +10
   *   more than 2 clubs: out of the zone. No points that round, and every club won is added to the player's TALLY (the "Over" count
   *   on the scorecard), which carries from round to round within a game. Each time the tally reaches 6 the player loses 30 points
   *   at the end of that round and the tally drops by 6 (a round that reaches 12 costs 60).
   *   no zone this round: no points are earned, and EVERY club won is added to the tally. The same Over rules apply, so the only
   *   points a No-Zone player can lose come from the tally reaching 6.
   * A game total that falls to 50 or less bounces: 100 points are ADDED to it (50 becomes 150, 30 becomes 130).
   * The player with the MOST points after the last round wins. A tie in points is broken by the clubs won over the whole match:
   * the player who won FEWER clubs ranks higher (rankPlayers); players still level share the place.
   * A new game (Expert Mode has two) starts everyone on 100 points with empty tallies.
   * A player with no zone has zone null; the one zone is numbered 0.
   */
  const CLUB_POINTS = 10;
  const START_POINTS = 100;
  const CAP_LOW = 50; // a total that falls to this or below bounces
  const BOUNCE_BONUS = 100; // points added by a bounce
  const TALLY_LIMIT = 6; // clubs outside the zone that cost a penalty
  const TALLY_PENALTY = 30;
  const TALLY_COST_PER_CLUB = TALLY_PENALTY / TALLY_LIMIT; // 5 points: what the AI treats a tallied club as costing
  const ZONES = [{ id: 0, min: 0, max: 2, label: '0-2', rewards: [30, 20, 10] }];
  const NO_ZONE_LABEL = 'None';

  function zoneOf(id) {
    return ZONES.find((z) => z.id === id) || null;
  }
  function zoneLabel(id) {
    const z = zoneOf(id);
    return z ? z.label : NO_ZONE_LABEL;
  }
  // Short reward line for the UI, e.g. "+30, +20 or +10".
  function zoneReward(id) {
    const z = zoneOf(id);
    if (!z) return 'no points';
    return z.rewards.map((p) => '+' + p).join(', ').replace(/, ([^,]*)$/, ' or $1');
  }

  /*
   * Who holds the zone in a round. Round 0: the Dealer has no zone, then West, North and East get 0-2. Every round the
   * pattern moves one seat clockwise, so over four rounds each player sits one round out with no zone.
   * Returns { dealer: null|0, west: ..., north: ..., east: ... }.
   */
  function zonesForRound(roundIndex) {
    const out = {};
    SEATS.forEach((seat, i) => {
      const slot = (((i - roundIndex) % SEATS.length) + SEATS.length) % SEATS.length; // 0 = no zone
      out[seat] = slot === 0 ? null : 0;
    });
    return out;
  }

  // One round for one player, given the clubs won, the zone and the tally brought into the round.
  // kind: 'bonus' (inside your zone), 'free' (no points either way this round), 'miss' (the tally reached its limit: points lost)
  // Returns { points, kind, tally (after the round), penalties (how many times the tally limit was reached) }.
  function scoreZoneRound(won, zoneId, tallyBefore) {
    const z = zoneOf(zoneId);
    let tally = tallyBefore || 0;
    if (z && won >= z.min && won <= z.max) return { points: z.rewards[won], kind: 'bonus', tally: tally, penalties: 0 };
    // Out of the zone, or no zone at all: every club won this round joins the tally (a No-Zone player earns no points).
    tally += won;
    let penalties = 0;
    while (tally >= TALLY_LIMIT) {
      tally -= TALLY_LIMIT;
      penalties++;
    }
    return { points: penalties ? -TALLY_PENALTY * penalties : 0, kind: penalties || z ? 'miss' : 'free', tally: tally, penalties: penalties };
  }
  // The same without a tally (what one round scores on its own).
  function scoreZone(won, zoneId) {
    const r = scoreZoneRound(won, zoneId, 0);
    return { points: r.points, kind: r.kind };
  }

  // The cost of ending a round with n clubs when you hold this zone, in CLUBS (points / 10), which is the scale the
  // AI's card choice was tuned in. Clubs outside the zone (and every club with no zone) are charged at the tally's average
  // cost (5 points each), since the penalty only lands when the tally fills up. The AI plays against this.
  function zoneUtility(zoneId) {
    const z = zoneOf(zoneId);
    if (!z) return (n) => (n * TALLY_COST_PER_CLUB) / CLUB_POINTS;
    return (n) => (n <= z.max ? -z.rewards[n] / CLUB_POINTS : (n * TALLY_COST_PER_CLUB) / CLUB_POINTS);
  }

  // clubsWon: seat -> clubs this round. tallies: seat -> tally brought into the round (optional, default 0).
  function scoreRound(clubsWon, zones, tallies) {
    const points = {};
    const kinds = {};
    const after = {};
    const penalties = {};
    SEATS.forEach((seat) => {
      const r = scoreZoneRound(clubsWon[seat] || 0, zones[seat] === undefined ? null : zones[seat], tallies && tallies[seat]);
      points[seat] = r.points;
      kinds[seat] = r.kind;
      after[seat] = r.tally;
      penalties[seat] = r.penalties;
    });
    return { points: points, kinds: kinds, tallies: after, penalties: penalties };
  }

  // The bounce: a total that has fallen to 50 or less (CAP_LOW) gets 100 points added (BOUNCE_BONUS), once per round.
  // Returns the new total and 'low' when it bounced.
  function applyCap(total) {
    if (total <= CAP_LOW) return { total: total + BOUNCE_BONUS, bounce: 'low' };
    return { total: total, bounce: null };
  }

  // Most points first; ties share a place and the next place follows on (1, 1, 2, 3).
  // Final standings. `totals` = seat -> points. `clubs` (optional) = seat -> the clubs each player won over the whole match.
  // Players are ordered by points, highest first. A tie in points is broken by the clubs: the player who won FEWER clubs
  // ranks higher, because the game rewards winning fewer clubs. Players who are still level on both share a place.
  // Places are dense (1, 1, 2, 3), so a tie for the last spot shares the place above it and "4th" is never shared.
  function rankPlayers(totals, clubs) {
    const rows = SEATS.map((seat) => ({
      seat: seat,
      points: totals[seat] === undefined ? START_POINTS : totals[seat],
      clubs: clubs && clubs[seat] !== undefined ? clubs[seat] : 0,
    }));
    rows.sort((a, b) => b.points - a.points || a.clubs - b.clubs); // stable: still-level players keep table order
    rows.forEach((row) => {
      const better = rows.filter((r) => r.points > row.points || (r.points === row.points && r.clubs < row.clubs));
      row.place = 1 + new Set(better.map((r) => r.points + ':' + r.clubs)).size;
    });
    return rows;
  }

  return {
    SUITS, SEATS, SEAT_NAME, SEAT_TITLE, SEAT_SHORT, setPlayerNames, resetPlayerNames, CARDS_PER_PLAYER, BOOKS_PER_ROUND, ROUNDS,
    LEVELS, DEFAULT_LEVEL, levelInfo, levelFor,
    makeCard, createDeck, shuffle, deal, nextSeat, rightOf, leaderForRound,
    legalCards, resolveBook, describeBook, scoreZone, scoreZoneRound, zoneUtility, scoreRound, applyCap, rankPlayers,
    CLUB_POINTS, START_POINTS, CAP_LOW, BOUNCE_BONUS, TALLY_LIMIT, TALLY_PENALTY, ZONES, NO_ZONE_LABEL, zoneOf, zoneLabel, zoneReward, zonesForRound,
  };
});
