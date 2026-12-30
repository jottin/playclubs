'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules.js');
const AI = require('../js/ai.js');
const { createGame } = require('../js/engine.js');

// Tiny seeded RNG so failures are reproducible.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const c = (suit, rank) => R.makeCard(suit, rank);
const play = (seat, suit, rank) => ({ seat, card: c(suit, rank) });

test('deck has 52 unique cards; deal gives 7 each and sets 24 aside', () => {
  const deck = R.createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((x) => x.id)).size, 52);
  const { hands, setAside } = R.deal(mulberry32(1));
  R.SEATS.forEach((s) => assert.equal(hands[s].length, 7));
  assert.equal(setAside.length, 24);
  const all = [].concat(...R.SEATS.map((s) => hands[s]), setAside);
  assert.equal(new Set(all.map((x) => x.id)).size, 52);
});

test('Aces are high and 2s are low', () => {
  assert.equal(c('hearts', 14).label, 'A');
  assert.equal(c('hearts', 2).rank, 2);
  assert.ok(c('hearts', 14).rank > c('hearts', 13).rank);
});

test('round leaders: West, North, East, then the Dealer', () => {
  assert.deepEqual([0, 1, 2, 3].map(R.leaderForRound), ['west', 'north', 'east', 'dealer']);
  assert.equal(new Set([0, 1, 2, 3].map(R.leaderForRound)).size, 4);
});

test('turn order is clockwise: dealer -> west -> north -> east', () => {
  assert.equal(R.nextSeat('dealer'), 'west');
  assert.equal(R.nextSeat('west'), 'north');
  assert.equal(R.nextSeat('north'), 'east');
  assert.equal(R.nextSeat('east'), 'dealer');
});

test('must follow suit; clubs are only legal off-suit when the lead suit is missing', () => {
  const hand = [c('hearts', 5), c('clubs', 9), c('spades', 3)];
  assert.deepEqual(R.legalCards(hand, 'hearts').map((x) => x.id), ['H5']);
  assert.deepEqual(R.legalCards(hand, 'diamonds').length, 3); // void: anything, clubs included
  assert.deepEqual(R.legalCards(hand, 'clubs').map((x) => x.id), ['C9']); // club lead must be followed
  assert.equal(R.legalCards(hand, null).length, 3); // leading: anything
  // clubs locked (no club played yet this round, including all of the first book): the leader may not lead a club, unless the whole hand is clubs
  assert.deepEqual(R.legalCards(hand, null, true).map((x) => x.id), hand.filter((x) => x.suit !== 'clubs').map((x) => x.id));
  const allClubs = [{ id: 'C2', suit: 'clubs', rank: 2 }, { id: 'C5', suit: 'clubs', rank: 5 }];
  assert.equal(R.legalCards(allClubs, null, true).length, 2);
  assert.deepEqual(R.legalCards(hand, 'hearts', true).map((x) => x.id), ['H5']); // followers are not affected
});

test('highest non-club wins even when clubs are in the book', () => {
  const r = R.resolveBook([play('west', 'hearts', 4), play('north', 'clubs', 14), play('east', 'hearts', 9), play('dealer', 'clubs', 13)]);
  assert.equal(r.winner, 'east');
  assert.equal(r.clubs, 2);
  assert.equal(r.reason, 'highest-lead-suit');
  assert.equal(R.describeBook(r).text, 'By playing the highest-ranked card of the leading suit.');
});

test('four clubs: highest club wins', () => {
  const r = R.resolveBook([play('west', 'clubs', 3), play('north', 'clubs', 12), play('east', 'clubs', 9), play('dealer', 'clubs', 5)]);
  assert.equal(r.winner, 'north');
  assert.equal(r.clubs, 4);
  assert.equal(r.reason, 'highest-club');
});

test('club-led book: the highest club wins even when non-clubs are played', () => {
  const r = R.resolveBook([play('west', 'clubs', 5), play('north', 'hearts', 14), play('east', 'clubs', 9), play('dealer', 'diamonds', 2)]);
  assert.equal(r.winner, 'east');
  assert.equal(r.reason, 'highest-club');
  assert.equal(r.clubs, 2);
  assert.equal(R.describeBook(r).text, 'By playing the highest-ranked club card.');
  // a higher non-club still cannot beat a matched club lead
  const q = R.resolveBook([play('west', 'clubs', 9), play('north', 'clubs', 5), play('east', 'spades', 14), play('dealer', 'hearts', 13)]);
  assert.equal(q.winner, 'west');
});

test('leader wins when nobody else matches or beats', () => {
  const r = R.resolveBook([play('west', 'hearts', 6), play('north', 'clubs', 14), play('east', 'clubs', 2), play('dealer', 'clubs', 8)]);
  assert.equal(r.winner, 'west');
  assert.equal(r.reason, 'uncontested-lead');
  assert.equal(R.describeBook(r).text, 'By leading a suit that no other player could match.');
});

test('lead suit unmatched: the leader wins whatever the ranks, even against higher off-suit cards', () => {
  const r = R.resolveBook([play('west', 'diamonds', 2), play('north', 'spades', 14), play('east', 'hearts', 13), play('dealer', 'clubs', 9)]);
  assert.equal(r.winner, 'west');
  assert.equal(r.reason, 'uncontested-lead');
  assert.equal(r.clubs, 1);
  // equal-ranked off-suit cards make no difference when the lead is unmatched
  const t = R.resolveBook([play('west', 'diamonds', 2), play('north', 'spades', 9), play('east', 'hearts', 9), play('dealer', 'clubs', 9)]);
  assert.equal(t.winner, 'west');
});

test('an off-suit card never wins a non-club-led book (even if higher than the matching cards)', () => {
  const r = R.resolveBook([play('west', 'hearts', 4), play('north', 'spades', 14), play('east', 'hearts', 9), play('dealer', 'clubs', 2)]);
  assert.equal(r.winner, 'east');
  assert.equal(r.clubs, 1);
  const q = R.resolveBook([play('west', 'hearts', 4), play('north', 'spades', 14), play('east', 'hearts', 9), play('dealer', 'diamonds', 13)]);
  assert.equal(q.winner, 'east');
});

test('only three winning explanations exist', () => {
  const texts = [
    R.resolveBook([play('west', 'hearts', 4), play('north', 'clubs', 14), play('east', 'hearts', 9), play('dealer', 'spades', 13)]), // lead suit
    R.resolveBook([play('west', 'hearts', 4), play('north', 'clubs', 14), play('east', 'spades', 9), play('dealer', 'spades', 13)]), // unmatched lead
    R.resolveBook([play('west', 'clubs', 4), play('north', 'clubs', 14), play('east', 'spades', 9), play('dealer', 'hearts', 13)]), // club lead
  ].map((r) => R.describeBook(r).text);
  assert.deepEqual(texts, [
    'By playing the highest-ranked card of the leading suit.',
    'By leading a suit that no other player could match.',
    'By playing the highest-ranked club card.',
  ]);
});

test('book dialog titles match the spec', () => {
  const titles = ['dealer', 'west', 'north', 'east'].map((w) =>
    R.describeBook({ winner: w, reason: 'highest-lead-suit', clubs: 0 }).title);
  assert.deepEqual(titles, ['You won the book!', 'Player West won the book!', 'Player North won the book!', 'Player East won the book!']);
});

test('scoring: zone 0-2 pays 30 / 20 / 10 for 0 / 1 / 2 clubs; more clubs are tallied; with no zone every club is tallied and no points are earned', () => {
  assert.deepEqual(R.scoreZone(0, 0), { points: 30, kind: 'bonus' });
  assert.deepEqual(R.scoreZone(1, 0), { points: 20, kind: 'bonus' });
  assert.deepEqual(R.scoreZone(2, 0), { points: 10, kind: 'bonus' });
  // out of the zone: no points on their own, the clubs go on the tally
  assert.deepEqual(R.scoreZoneRound(3, 0, 0), { points: 0, kind: 'miss', tally: 3, penalties: 0 });
  assert.deepEqual(R.scoreZoneRound(5, 0, 0), { points: 0, kind: 'miss', tally: 5, penalties: 0 });
  assert.deepEqual(R.scoreZoneRound(6, 0, 0), { points: -30, kind: 'miss', tally: 0, penalties: 1 });
  assert.deepEqual(R.scoreZoneRound(3, 0, 3), { points: -30, kind: 'miss', tally: 0, penalties: 1 }); // reaches exactly 6
  assert.deepEqual(R.scoreZoneRound(3, 0, 4), { points: -30, kind: 'miss', tally: 1, penalties: 1 });
  assert.deepEqual(R.scoreZoneRound(6, 0, 4), { points: -30, kind: 'miss', tally: 4, penalties: 1 }); // tally 4 + 6 = 10: lose 30, 4 carries over
  assert.deepEqual(R.scoreZoneRound(7, 0, 5), { points: -60, kind: 'miss', tally: 0, penalties: 2 }); // 12 tallied: lose 60
  // clubs inside the zone never join the tally, and the tally carries through a round inside the zone
  assert.deepEqual(R.scoreZoneRound(2, 0, 5), { points: 10, kind: 'bonus', tally: 5, penalties: 0 });
  assert.deepEqual(R.scoreZoneRound(0, 0, 5), { points: 30, kind: 'bonus', tally: 5, penalties: 0 });
  // no zone: no points are earned and EVERY club joins the tally; the same Over rules apply (6 reached: lose 30, extra carries on)
  assert.deepEqual(R.scoreZone(0, null), { points: 0, kind: 'free' });
  assert.deepEqual(R.scoreZone(1, null), { points: 0, kind: 'free' });
  assert.deepEqual(R.scoreZone(6, null), { points: -30, kind: 'miss' });
  assert.deepEqual(R.scoreZoneRound(0, null, 5), { points: 0, kind: 'free', tally: 5, penalties: 0 });
  assert.deepEqual(R.scoreZoneRound(3, null, 0), { points: 0, kind: 'free', tally: 3, penalties: 0 });
  assert.deepEqual(R.scoreZoneRound(6, null, 0), { points: -30, kind: 'miss', tally: 0, penalties: 1 }); // 6 clubs from a zero count
  assert.deepEqual(R.scoreZoneRound(4, null, 3), { points: -30, kind: 'miss', tally: 1, penalties: 1 }); // a carried 3 + 4 = 7: lose 30, 1 carries over
  assert.deepEqual(R.scoreZoneRound(1, null, 5), { points: -30, kind: 'miss', tally: 0, penalties: 1 }); // a carried 5 + 1 = 6
  assert.deepEqual(R.scoreZoneRound(7, null, 5), { points: -60, kind: 'miss', tally: 0, penalties: 2 }); // a carried 5 + 7 = 12: lose 60
  assert.equal(R.START_POINTS, 100);
  assert.equal(R.CLUB_POINTS, 10);
  assert.equal(R.TALLY_LIMIT, 6);
  assert.equal(R.TALLY_PENALTY, 30);
  assert.deepEqual(R.ZONES.map((z) => z.label), ['0-2']);
  assert.equal(R.zoneReward(0), '+30, +20 or +10');
});

test('round scoring uses each player\'s own zone and tally', () => {
  const s = R.scoreRound({ dealer: 2, west: 0, north: 5, east: 6 }, { dealer: null, west: 0, north: 0, east: 0 }, { dealer: 3, west: 5, north: 0, east: 4 });
  assert.deepEqual(s.points, { dealer: 0, west: 30, north: 0, east: -30 });
  assert.deepEqual(s.kinds, { dealer: 'free', west: 'bonus', north: 'miss', east: 'miss' });
  assert.deepEqual(s.tallies, { dealer: 5, west: 5, north: 5, east: 4 }); // the no-zone dealer's 2 clubs joined the held 3
  assert.deepEqual(s.penalties, { dealer: 0, west: 0, north: 0, east: 1 });
});

test('the zone rotates one seat clockwise each round: three players hold 0-2, one has none, and everyone sits out once', () => {
  assert.deepEqual(R.zonesForRound(0), { dealer: null, west: 0, north: 0, east: 0 });
  assert.deepEqual(R.zonesForRound(1), { dealer: 0, west: null, north: 0, east: 0 });
  assert.deepEqual(R.zonesForRound(2), { dealer: 0, west: 0, north: null, east: 0 });
  assert.deepEqual(R.zonesForRound(3), { dealer: 0, west: 0, north: 0, east: null });
  R.SEATS.forEach((seat) => {
    const seen = [0, 1, 2, 3].map((r) => R.zonesForRound(r)[seat]).map(String).sort();
    assert.deepEqual(seen, ['0', '0', '0', 'null']);
  });
});

test('zone utility is the cost in clubs (points / 10); clubs outside the zone cost 5 points each (the tally\'s average); the AI plays against it', () => {
  for (let won = 0; won <= 10; won++) {
    assert.equal(R.zoneUtility(0)(won), won <= 2 ? -[30, 20, 10][won] / 10 : won * 0.5);
    assert.equal(R.zoneUtility(null)(won), won * 0.5); // no zone: every club is charged at the tally's average cost
  }
  assert.equal(R.zoneUtility(0)(0), -3); // the AI chases the zero-club bonus
  assert.ok(R.zoneUtility(0)(0) < R.zoneUtility(0)(1) && R.zoneUtility(0)(1) < R.zoneUtility(0)(2) && R.zoneUtility(0)(2) < R.zoneUtility(0)(3), 'fewer clubs is always better');
  assert.equal(R.zoneUtility(null)(3), 1.5);
});

test('engine issues the zones at the start of each round; there is no bidding phase', () => {
  const g = createGame({ rng: mulberry32(3) });
  R.SEATS.forEach((s) => assert.equal(g.state.gamePoints[s], 100));
  g.startRound();
  assert.equal(g.state.phase, 'playing');
  assert.deepEqual(g.state.zones, R.zonesForRound(0));
  assert.equal(g.state.turn, 'west');
  while (g.state.phase === 'playing') {
    for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
    g.completeBook();
  }
  const fin = g.finishRound();
  R.SEATS.forEach((s) => assert.equal(g.state.gamePoints[s], R.applyCap(100 + fin.points[s]).total));
  assert.deepEqual(fin.zones, R.zonesForRound(0));
  g.startRound();
  assert.deepEqual(g.state.zones, R.zonesForRound(1));
});

test('final ranking: most points first, ties share a place', () => {
  const rows = R.rankPlayers({ dealer: 85, west: 110, north: 85, east: 60 });
  assert.deepEqual(rows.map((r) => [r.seat, r.place]), [['west', 1], ['dealer', 2], ['north', 2], ['east', 3]]);
  // Two tied at the top: the next players are 2nd, not 3rd.
  const tied = R.rankPlayers({ dealer: 100, west: 100, north: 60, east: 60 });
  assert.deepEqual(tied.map((r) => r.place), [1, 1, 2, 2]);
});

test('tiebreak: level on points, the player who won FEWER clubs ranks higher; players level on both share a place', () => {
  // The screenshot case: all four on 170, ranked by clubs 2, 3, 5, 8.
  const four = R.rankPlayers({ dealer: 170, west: 170, north: 170, east: 170 }, { dealer: 2, west: 8, north: 3, east: 5 });
  assert.deepEqual(four.map((r) => [r.seat, r.place]), [['dealer', 1], ['north', 2], ['east', 3], ['west', 4]]);
  // A tie for first, decided by clubs; the rest is untouched.
  const top = R.rankPlayers({ dealer: 140, west: 140, north: 120, east: 90 }, { dealer: 9, west: 4, north: 1, east: 0 });
  assert.deepEqual(top.map((r) => [r.seat, r.place]), [['west', 1], ['dealer', 2], ['north', 3], ['east', 4]]);
  // Clubs never lift a player above someone with more points.
  const points = R.rankPlayers({ dealer: 100, west: 110, north: 90, east: 80 }, { dealer: 0, west: 20, north: 0, east: 0 });
  assert.deepEqual(points.map((r) => r.seat), ['west', 'dealer', 'north', 'east']);
  // Still level on points AND clubs: they share the place (and the next place is the next number).
  const level = R.rankPlayers({ dealer: 130, west: 130, north: 100, east: 70 }, { dealer: 6, west: 6, north: 2, east: 2 });
  assert.deepEqual(level.map((r) => r.place), [1, 1, 2, 3]);
  // A tie for the last spot shares the place above it, so 4th is never shared.
  const last = R.rankPlayers({ dealer: 150, west: 120, north: 90, east: 90 }, { dealer: 1, west: 1, north: 5, east: 5 });
  assert.deepEqual(last.map((r) => r.place), [1, 2, 3, 3]);
  // No clubs given: the same as before (points only).
  assert.deepEqual(R.rankPlayers({ dealer: 100, west: 100, north: 60, east: 60 }).map((r) => r.place), [1, 1, 2, 2]);
});

test('tiebreak: 4th place is never shared, over many real games; the club totals add up', () => {
  const E = require('../js/engine.js');
  for (let seed = 1; seed <= 150; seed++) {
    const g = E.createGame({ rng: mulberry32(seed), randomPlays: 1 });
    let guard = 0;
    while (g.state.phase !== 'game-over' && guard++ < 2000) {
      g.startRound();
      while (g.state.phase === 'playing') {
        while (g.state.phase === 'playing' && g.state.book.length < 4) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
        g.completeBook();
      }
      g.finishRound();
    }
    const clubs = g.overallClubs();
    const sum = R.SEATS.reduce((a, s) => a + clubs[s], 0);
    const clubsDealt = g.state.history.reduce((a, h) => a + R.SEATS.reduce((b, s) => b + h.clubs[s], 0), 0);
    assert.equal(sum, clubsDealt);
    const ranked = R.rankPlayers(g.overall(), clubs);
    assert.ok(ranked.filter((r) => r.place === 4).length <= 1, 'at most one 4th place');
    for (let i = 1; i < ranked.length; i++) {
      const a = ranked[i - 1], b = ranked[i];
      assert.ok(a.points > b.points || (a.points === b.points && a.clubs <= b.clubs), 'sorted by points, then fewer clubs');
    }
  }
});

test('AI always plays a legal card', () => {
  const rng = mulberry32(42);
  for (let i = 0; i < 300; i++) {
    const { hands } = R.deal(rng);
    const lead = ['clubs', 'hearts', 'spades', 'diamonds'][i % 4];
    const book = [{ seat: 'west', card: c(lead, 2 + (i % 12)) }];
    const hand = hands.north;
    const pick = AI.chooseCard({ hand, book, clubsWon: i % 9, played: book.map((p) => p.card), rng });
    assert.ok(R.legalCards(hand, lead).some((x) => x.id === pick.id));
  }
});

test('engine rejects illegal moves and wrong turns', () => {
  const g = createGame({ rng: mulberry32(7) });
  g.startRound();
  assert.equal(g.state.phase, 'playing');
  assert.equal(g.state.turn, 'west');
  assert.throws(() => g.play('north', g.state.hands.north[0].id), /not north's turn/);
  const west = g.state.hands.west[0];
  g.play('west', west.id);
  const north = g.state.hands.north;
  const offSuit = north.find((x) => x.suit !== west.suit);
  if (north.some((x) => x.suit === west.suit) && offSuit) {
    assert.throws(() => g.play('north', offSuit.id), /leading suit/);
  }
});

// Plays complete games with the AI in every seat and checks the bookkeeping.
{
  test('full-game simulation: 4 rounds x 7 books, cards and clubs all accounted for', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rng = mulberry32(seed);
      const g = createGame({ rng });
      const leaders = [];
      for (let round = 0; round < R.ROUNDS; round++) {
        g.startRound();
        leaders.push(g.state.leader);
        assert.equal(g.state.phase, 'playing');
        assert.deepEqual(g.state.zones, R.zonesForRound(round));
        const dealtClubs = [].concat(...R.SEATS.map((s) => g.state.hands[s])).filter((x) => x.suit === 'clubs').length;
        let books = 0;
        while (g.state.phase === 'playing') {
          for (let i = 0; i < 4; i++) {
            const seat = g.state.turn;
            const pick = g.aiPick(seat);
            const out = g.play(seat, pick.id);
            if (i === 3) assert.ok(out.bookFull);
          }
          const done = g.completeBook();
          books++;
          assert.equal(done.roundOver, books === 7);
        }
        assert.equal(books, 7);
        const sum = R.SEATS.reduce((n, s) => n + g.state.clubsWon[s], 0);
        assert.equal(sum, dealtClubs, 'every dealt club is won by someone');
        const fin = g.finishRound();
        assert.equal(fin.gameOver, round === R.ROUNDS - 1);
        R.SEATS.forEach((seat) => {
          assert.equal(fin.points[seat], R.scoreZoneRound(g.state.clubsWon[seat], g.state.zones[seat], fin.tallyBefore[seat]).points);
          assert.ok(fin.points[seat] <= 30 && fin.points[seat] % 10 === 0);
        });
      }
      assert.deepEqual(leaders, ['west', 'north', 'east', 'dealer']);
      assert.equal(g.state.phase, 'game-over');
      assert.equal(g.state.history.length, 4);
    }
  });
}

test('AI play toward the zone: simulation guard', () => {
  const hit = { 0: 0 };
  const use = { 0: 0 };
  let total = 0, lost = 0, bonus = 0, none = 0, noneLost = 0, finalSum = 0; // lost/bonus are summed in points
  const games = 300;
  for (let seed = 1; seed <= games; seed++) {
    const g = createGame({ rng: mulberry32(1000 + seed) });
    while (g.state.phase !== 'game-over') {
      g.startRound();
      while (g.state.phase === 'playing') {
        for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
        g.completeBook();
      }
      const fin = g.finishRound();
      R.SEATS.forEach((seat) => {
        total++;
        const z = fin.zones[seat];
        if (z === null) { none++; if (fin.points[seat] < 0) noneLost -= fin.points[seat]; return; }
        use[z]++;
        if (fin.kinds[seat] === 'bonus') { hit[z]++; bonus += fin.points[seat]; }
        if (fin.points[seat] < 0) lost -= fin.points[seat];
      });
    }
    R.SEATS.forEach((seat) => (finalSum += g.state.gamePoints[seat]));
  }
  assert.equal(none, total / 4, 'one player in four has no zone each round');
  assert.equal(use[0], (total / 4) * 3, 'three players in four hold the zone each round');
  // hit rate: 0-2 is the zone almost two rounds in three end inside
  assert.ok(hit[0] / use[0] > 0.5 && hit[0] / use[0] < 0.85, '0-2 hit ' + (hit[0] / use[0]).toFixed(2));
  // having no zone is still the weakest round (nothing is earned), but it only costs when the Over count fills up
  const noneAvg = noneLost / none; // points lost per no-zone round
  const zoneAvg = (lost - bonus) / (total - none); // net points lost per zoned round (rewards counted back)
  assert.ok(noneAvg > 2 && noneAvg < 12, 'no-zone loss ' + noneAvg.toFixed(1));
  assert.ok(zoneAvg < noneAvg - 5, 'zone rounds score better than no-zone rounds (' + zoneAvg.toFixed(1) + ' vs ' + noneAvg.toFixed(1) + ')');
  const avgFinal = finalSum / (games * 4);
  assert.ok(avgFinal > 105 && avgFinal < 150, 'average final ' + avgFinal.toFixed(1)); // the zone pays far more than it costs: scores climb above 100
});

test('player names: a real hurricane name per seat, different every game', () => {
  const N = require('../js/names.js');
  assert.ok(N.HURRICANE_NAMES.length > 200);
  assert.equal(new Set(N.HURRICANE_NAMES).size, N.HURRICANE_NAMES.length, 'no duplicates in the list');
  assert.ok(N.HURRICANE_NAMES.every((n) => /^[A-Z][a-z]+$/.test(n)), 'plain single-word names');
  for (const name of ['Hugo', 'Katrina', 'Camille', 'Andrew', 'Sandy', 'Arthur', 'Wendy']) assert.ok(N.HURRICANE_NAMES.includes(name), name);

  for (let seed = 1; seed <= 300; seed++) {
    let a = seed;
    const rng = () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; };
    const picked = N.pickNames(R.SEATS, rng);
    const names = R.SEATS.map((s) => picked[s]);
    assert.equal(new Set(names).size, 4, 'four different names');
    assert.ok(names.every((n) => N.HURRICANE_NAMES.includes(n)));
    assert.ok(picked.dealer.length <= N.MAX_HUMAN_LENGTH, 'the human name has to fit on the scorecard');
  }
  const first = N.pickNames(R.SEATS, () => 0.5);
  assert.deepEqual(N.pickNames(R.SEATS, () => 0.5), first, 'same random source gives the same names');
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(N.pickNames(R.SEATS).west);
  assert.ok(seen.size > 10, 'random picks vary');
});

test('player names show up in the scorecards, book dialogs and scoreboards, and can be reset; the human is always "You"', () => {
  R.setPlayerNames({ dealer: 'Hugo', west: 'Ida', north: 'Camille', east: 'Ike' });
  assert.equal(R.SEAT_NAME.dealer, 'You'); // dialogs and summaries
  assert.equal(R.SEAT_SHORT.dealer, 'You'); // south scorecard
  assert.equal(R.SEAT_TITLE.dealer, 'You');
  assert.equal(R.SEAT_NAME.north, 'Camille');
  const titles = R.SEATS.map((w) => R.describeBook({ winner: w, reason: 'highest-lead-suit', clubs: 0 }).title);
  assert.deepEqual(titles, ['You won the book!', 'Ida won the book!', 'Camille won the book!', 'Ike won the book!']);
  R.resetPlayerNames();
  assert.equal(R.SEAT_NAME.dealer, 'You');
  assert.equal(R.SEAT_SHORT.dealer, 'You');
  assert.equal(R.SEAT_NAME.west, 'West');
  assert.equal(R.SEAT_TITLE.east, 'Player East');
});

test('Expert Mode off = Beginner (4 rounds, random plays), on = Expert (8 rounds, looks ahead)', () => {
  assert.deepEqual(R.LEVELS.map((l) => l.rounds), [4, 8]);
  assert.deepEqual(R.LEVELS.map((l) => l.label), ['Beginner', 'Expert']);
  assert.equal(R.levelInfo(undefined).id, R.DEFAULT_LEVEL);
  assert.equal(R.levelFor(false).label, 'Beginner');
  assert.equal(R.levelFor(true).label, 'Expert');
  assert.ok(R.LEVELS.every((l) => l.mistakes === 0), 'no level makes deliberate mistakes any more');
  assert.ok(!R.LEVELS[0].search && R.LEVELS[1].search > 0, 'only Expert looks ahead');
  assert.deepEqual(R.LEVELS.map((l) => l.randomPlays), [1, 0], 'Beginner plays one random card per round, Expert none');
  [1, 2].forEach((lv) => {
    const g = createGame({ rng: mulberry32(40 + lv), level: lv });
    assert.equal(g.state.totalRounds, 4 * lv);
    let rounds = 0;
    while (g.state.phase !== 'game-over') {
      g.startRound();
      while (g.state.phase === 'playing') {
        while (g.state.phase === 'playing' && g.state.book.length < 4) g.play(g.state.turn, g.aiPick(g.state.turn).id);
        g.completeBook();
      }
      g.finishRound();
      rounds++;
    }
    assert.equal(rounds, 4 * lv);
    assert.equal(g.state.history.length, 4 * lv);
  });
});

test('zones keep rotating cleanly past round 4', () => {
  assert.deepEqual(R.zonesForRound(4), R.zonesForRound(0));
  assert.deepEqual(R.zonesForRound(9), R.zonesForRound(1));
  assert.equal(R.leaderForRound(5), R.leaderForRound(1));
});

test('bounce rule: a total of 50 or less gets 100 points added; there is no upper bounce', () => {
  assert.equal(R.CAP_LOW, 50);
  assert.equal(R.BOUNCE_BONUS, 100);
  assert.equal(R.CAP_HIGH, undefined);
  assert.deepEqual(R.applyCap(51), { total: 51, bounce: null });
  assert.deepEqual(R.applyCap(50), { total: 150, bounce: 'low' });
  assert.deepEqual(R.applyCap(30), { total: 130, bounce: 'low' });
  assert.deepEqual(R.applyCap(1), { total: 101, bounce: 'low' });
  assert.deepEqual(R.applyCap(199), { total: 199, bounce: null });
  assert.deepEqual(R.applyCap(200), { total: 200, bounce: null });
  assert.deepEqual(R.applyCap(0), { total: 100, bounce: 'low' });
  assert.deepEqual(R.applyCap(-20), { total: 80, bounce: 'low' });
  assert.equal(R.applyCap(R.applyCap(40).total).bounce, null, 'one bounce per round: the bonus lifts the total clear of the line');
});

test('engine applies the cap after each round and reports the bounce', () => {
  const g = createGame({ rng: mulberry32(11) });
  g.startRound();
  while (g.state.phase === 'playing') {
    for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
    g.completeBook();
  }
  // force the totals so the next scoring crosses each limit
  g.state.gamePoints.dealer = 5;   // any loss takes it to 50 or below
  g.state.gamePoints.west = 195;   // above 100 and never bounced
  g.state.gamePoints.north = 100;
  g.state.gamePoints.east = 100;
  const fin = g.finishRound();
  R.SEATS.forEach((seat) => {
    const expected = R.applyCap([5, 195, 100, 100][R.SEATS.indexOf(seat)] + fin.points[seat]);
    assert.equal(fin.before[seat], [5, 195, 100, 100][R.SEATS.indexOf(seat)] + fin.points[seat]);
    assert.equal(fin.bounces[seat], expected.bounce);
    assert.equal(g.state.gamePoints[seat], expected.total);
    assert.ok(g.state.gamePoints[seat] > 0, 'totals stay above 0');
  });
});

test('totals always stay above 0 over full games', () => {
  for (let n = 0; n < 40; n++) {
    const g = createGame({ rng: mulberry32(500 + n), rounds: 8 });
    while (g.state.phase !== 'game-over') {
      g.startRound();
      while (g.state.phase === 'playing') {
        for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
        g.completeBook();
      }
      g.finishRound();
      R.SEATS.forEach((seat) => assert.ok(g.state.gamePoints[seat] >= 1));
    }
  }
});

test('engine tallies the clubs won outside the zone across rounds, charges 30 each time it reaches 6, and clears the tally for a new game', () => {
  const g = createGame({ rng: mulberry32(21), rounds: 8 });
  let seenPenalty = false;
  for (let round = 0; round < 8; round++) {
    g.startRound();
    if (round === 4) R.SEATS.forEach((s) => assert.equal(g.state.tally[s], 0, 'a new game starts with empty tallies'));
    while (g.state.phase === 'playing') {
      for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
      g.completeBook();
    }
    const fin = g.finishRound();
    R.SEATS.forEach((seat) => {
      const r = R.scoreZoneRound(fin.clubs[seat], fin.zones[seat], fin.tallyBefore[seat]);
      assert.equal(fin.points[seat], r.points);
      assert.equal(fin.tally[seat], r.tally);
      assert.equal(g.state.tally[seat], r.tally);
      assert.ok(fin.tally[seat] >= 0 && fin.tally[seat] < R.TALLY_LIMIT);
      if (fin.zones[seat] === null) assert.equal(fin.tally[seat], (fin.tallyBefore[seat] + fin.clubs[seat]) % R.TALLY_LIMIT, 'a no-zone round tallies every club it won');
      if (fin.penalties[seat]) seenPenalty = true;
    });
  }
  assert.ok(seenPenalty, 'a penalty came up somewhere in 8 rounds of this seed');
});

test('Beginner: every computer player makes the planned random legal plays each round; the human seat and Expert make none', () => {
  function playRound(g, onPick) {
    g.startRound();
    while (g.state.phase === 'playing') {
      while (g.state.phase === 'playing' && g.state.book.length < 4) {
        const seat = g.state.turn;
        const planned = g.state.randomBooks[seat] && g.state.randomBooks[seat].has(g.state.bookNumber);
        const card = g.aiPick(seat);
        assert.ok(g.legalCards(seat).some((c) => c.id === card.id), 'every pick is a legal play, random or not');
        onPick(seat, planned);
        g.play(seat, card.id);
      }
      g.completeBook();
    }
    g.finishRound();
  }
  const beginner = createGame({ rng: mulberry32(8), level: 1 });
  while (beginner.state.phase !== 'game-over') {
    const seen = { west: 0, north: 0, east: 0, dealer: 0 };
    playRound(beginner, (seat, planned) => { if (planned) seen[seat]++; });
    assert.deepEqual(seen, { west: 1, north: 1, east: 1, dealer: 0 }, 'one random play per computer player, none for the dealer seat');
  }
  const expert = createGame({ rng: mulberry32(9), level: 2 });
  let any = 0;
  playRound(expert, (seat, planned) => { if (planned) any++; });
  assert.equal(any, 0, 'Expert never plays at random');
  const override = createGame({ rng: mulberry32(10), level: 1, randomPlays: 0 });
  playRound(override, (seat, planned) => { if (planned) any++; });
  assert.equal(any, 0, 'the simulators can switch the random plays off');
});

test('Expert Mode setting: saved Hard Mode settings carry over, and the mode picks the level', () => {
  const store = {};
  global.window = { localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } } };
  global.window.ClubsRules = R;
  const load = () => { delete require.cache[require.resolve('../js/settings.js')]; require('../js/settings.js'); return global.window.ClubsSettings; };
  let S = load();
  assert.equal(S.get().expertMode, false, 'Beginner is the default');
  assert.equal(S.get().level, 1);
  assert.equal(S.rounds(), 4);
  S.set({ expertMode: true });
  assert.equal(S.get().level, 2);
  assert.equal(S.rounds(), 8);
  store['clubs.settings.v1'] = JSON.stringify({ confirmBooks: false, sound: true, hardMode: true });
  S = load();
  assert.equal(S.get().expertMode, true, 'a saved Hard Mode becomes Expert Mode');
  assert.equal(S.get().confirmBooks, false);
  delete global.window;
});

test('Expert Mode: two 4-round games, each starting on 100, added up at the end', () => {
  const g = createGame({ rng: mulberry32(77), level: 1, rounds: 8 }); // level 1 only to keep the test fast; the rounds make it an 8-round match
  const flags = [];
  while (g.state.phase !== 'game-over') {
    g.startRound();
    if (g.state.roundIndex === 4) {
      R.SEATS.forEach((seat) => assert.equal(g.state.gamePoints[seat], 100, 'game 2 starts everyone on 100'));
      assert.equal(g.state.gameIndex, 1);
    }
    while (g.state.phase === 'playing') {
      for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
      g.completeBook();
    }
    const fin = g.finishRound();
    flags.push([g.state.roundIndex, fin.game, fin.gameComplete, fin.gameOver]);
  }
  assert.deepEqual(flags.map((f) => f.slice(2)), [[false, false], [false, false], [false, false], [true, false], [false, false], [false, false], [false, false], [true, true]]);
  assert.deepEqual(flags.map((f) => f[1]), [0, 0, 0, 0, 1, 1, 1, 1]);
  assert.equal(g.state.gameTotals.length, 2);
  const sum = g.overall();
  R.SEATS.forEach((seat) => assert.equal(sum[seat], g.state.gameTotals[0][seat] + g.state.gameTotals[1][seat]));
  // each game's total is that game's 4 rounds of points starting from 100 (a round pays at most 30; there is no upper cap)
  g.state.gameTotals.forEach((gt) => R.SEATS.forEach((seat) => assert.ok(gt[seat] >= 1 && gt[seat] <= R.START_POINTS + 4 * 30)));
});

test('Beginner: one 4-round game, and overall() is that game\'s score', () => {
  const g = createGame({ rng: mulberry32(78), level: 1 });
  while (g.state.phase !== 'game-over') {
    g.startRound();
    while (g.state.phase === 'playing') {
      for (let i = 0; i < 4; i++) { const seat = g.state.turn; g.play(seat, g.aiPick(seat).id); }
      g.completeBook();
    }
    g.finishRound();
  }
  assert.equal(g.state.gameTotals.length, 1);
  assert.deepEqual(g.overall(), g.state.gamePoints);
});

test('clubs cannot lead a book until a club has been played into a book this round', () => {
  let locked = 0, afterBreak = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const g = createGame({ rng: mulberry32(7000 + seed) });
    while (g.state.phase !== 'game-over') {
      g.startRound();
      while (g.state.phase === 'playing') {
        for (let i = 0; i < 4; i++) {
          const seat = g.state.turn;
          const hand = g.state.hands[seat];
          const pick = g.aiPick(seat);
          if (i === 0) {
            const clubPlayed = g.state.played.some((x) => x.suit === 'clubs');
            const hadOther = hand.some((x) => x.suit !== 'clubs');
            if (!clubPlayed && hadOther) { locked++; assert.ok(pick.suit !== 'clubs', 'no club lead before a club has been played'); }
            if (clubPlayed && pick.suit === 'clubs') afterBreak++;
          }
          g.play(seat, pick.id); // the engine throws if the play is illegal
        }
        g.completeBook();
      }
      g.finishRound();
    }
  }
  assert.ok(locked > 200 && afterBreak > 50, 'both cases happen (' + locked + ' locked leads, ' + afterBreak + ' club leads after a club was played)');
});

test('a club discarded into a book unlocks club leads; a book without clubs does not', () => {
  const setup = () => {
    const g = createGame({ rng: mulberry32(5), randomPlays: 0 });
    g.startRound(); // round 1: West leads
    return g;
  };
  const ids = (list) => list.map((x) => x.id).sort();

  // North has no hearts, so he may discard a club on West's heart lead.
  let g = setup();
  g.state.hands.west = [c('hearts', 9), c('clubs', 3), c('diamonds', 5)];
  g.state.hands.north = [c('spades', 2), c('clubs', 4), c('diamonds', 7)];
  g.state.hands.east = [c('hearts', 4), c('spades', 8), c('diamonds', 2)];
  g.state.hands.dealer = [c('hearts', 2), c('spades', 6), c('diamonds', 9)];
  assert.equal(g.state.turn, 'west');
  assert.deepEqual(ids(g.legalCards('west')), ['D5', 'H9']); // the club cannot lead yet
  g.play('west', 'H9');
  assert.deepEqual(ids(g.legalCards('north')), ['C4', 'D7', 'S2']); // void in hearts: any card, clubs included
  g.play('north', 'C4');
  g.play('east', 'H4');
  g.play('dealer', 'H2');
  g.completeBook();
  assert.equal(g.state.turn, 'west'); // West won the book and leads again
  assert.deepEqual(ids(g.legalCards('west')), ['C3', 'D5']); // a club has been played, so clubs can lead now

  // A book without clubs leaves them locked.
  g = setup();
  g.state.hands.west = [c('hearts', 9), c('clubs', 3), c('diamonds', 5)];
  g.state.hands.north = [c('hearts', 3), c('clubs', 4), c('diamonds', 7)];
  g.state.hands.east = [c('hearts', 4), c('spades', 8), c('diamonds', 2)];
  g.state.hands.dealer = [c('hearts', 2), c('spades', 6), c('diamonds', 9)];
  g.play('west', 'H9'); g.play('north', 'H3'); g.play('east', 'H4'); g.play('dealer', 'H2');
  g.completeBook();
  assert.equal(g.state.turn, 'west');
  assert.deepEqual(ids(g.legalCards('west')), ['D5']); // still no club on the table, so no club lead

  // A leader holding only clubs may lead one even while they are locked.
  g = setup();
  g.state.hands.west = [c('clubs', 3), c('clubs', 8)];
  assert.deepEqual(ids(g.legalCards('west')), ['C3', 'C8']);
});
