/*
 * Plays many full games with the AI and reports how the assigned zones behave.
 * Usage: node tools/simulate.js [--games 6000] [--random 0]   (--random N: N random legal plays per computer player per round, as in Beginner)
 */
'use strict';
const R = require('../js/rules.js');
const { playGame } = require('./sim-core.js');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = Number(process.argv[i + 1]);
const GAMES = args.games || 6000;
const RANDOM = args.random || 0; // Beginner-style random plays per computer player per round (default 0: the plain odds-based player)
const pct = (x) => (100 * x).toFixed(1) + '%';

const slots = {}; // 'none' | 0 | 1 | 2 -> { n, points, hit }
const finals = [];
const seatWin = { dealer: 0, west: 0, north: 0, east: 0 };
let tie = 0, tieAfter = 0, gap = 0, low = 0, high = 0, rounds = 0, clubSum = 0, zeroClubs = 0;
for (let g = 0; g < GAMES; g++) {
  const st = playGame(1e5 + g, (r) => {
    const key = r.zone === null ? 'none' : r.zone;
    const c = (slots[key] = slots[key] || { n: 0, points: 0, hit: 0 });
    c.n++; c.points += r.points; if (r.kind === 'bonus') c.hit++;
    rounds++; clubSum += r.clubs; if (r.clubs === 0) zeroClubs++;
  }, RANDOM);
  const clubs = { dealer: 0, west: 0, north: 0, east: 0 }; // clubs won in the whole game: the tiebreak
  st.history.forEach((h) => R.SEATS.forEach((s) => (clubs[s] += h.clubs[s])));
  const level = R.rankPlayers(st.gamePoints); // points only
  if (level.filter((x) => x.place === 1).length > 1) tie++;
  const ranked = R.rankPlayers(st.gamePoints, clubs); // points, then fewer clubs
  const top = ranked.filter((x) => x.place === 1);
  if (top.length > 1) tieAfter++;
  top.forEach((t) => (seatWin[t.seat] += 1 / top.length));
  gap += ranked[0].points - ranked[3].points;
  R.SEATS.forEach((s) => { finals.push(st.gamePoints[s]); });
  st.history.forEach((h) => R.SEATS.forEach((s) => { if (h.bounces[s] === 'low') low++; }));
}
const avg = finals.reduce((a, b) => a + b, 0) / finals.length;
const sd = Math.sqrt(finals.reduce((a, b) => a + (b - avg) ** 2, 0) / finals.length);
console.log(GAMES + ' games');
console.log('average points per round by slot:');
[[0, '0-2'], ['none', 'no zone']].forEach(([k, label]) => {
  const c = slots[k];
  console.log('  ' + label.padEnd(8) + (c.points / c.n).toFixed(2).padStart(6) + (k === 'none' ? '' : '   hit ' + pct(c.hit / c.n)));
});
console.log('clubs won per player-round ' + (clubSum / rounds).toFixed(2) + ', rounds with no clubs ' + pct(zeroClubs / rounds));
console.log('average final ' + avg.toFixed(1) + ' (sd ' + sd.toFixed(1) + '), first-to-last gap ' + (gap / GAMES).toFixed(1) + ', tie for 1st on points ' + pct(tie / GAMES) + ', still tied after the fewest-clubs tiebreak ' + pct(tieAfter / GAMES));
console.log('bounces per game (a total of ' + R.CAP_LOW + ' or less gets +' + R.BOUNCE_BONUS + '): ' + (low / GAMES).toFixed(2));
console.log('share of wins by seat: ' + Object.keys(seatWin).map((k) => k + ' ' + pct(seatWin[k] / GAMES)).join(', '));
